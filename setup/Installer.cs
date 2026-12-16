using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Net.Http;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Win32;

namespace LudexSetup
{
    internal sealed class SetupOptions
    {
        public string Dir = Installer.InstallDir;
        public bool DesktopShortcut = true;
        public bool StartMenuShortcut = true;
        public bool AutoStart;
        public bool TestMode;
    }

    internal sealed class ManifestInfo
    {
        public string Version = "";
        public string Url = "";
        public string Sha256 = "";
        public long Size;
        public string App = "Ludex.exe";
    }

    internal static class Installer
    {
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern bool MoveFileEx(string existingFileName, string newFileName, int flags);

        private const int MoveFileDelayUntilReboot = 0x4;

        public const string AppName = "Ludex";
        public const string Publisher = "Ludex contributors";
        public const string ManifestUrl = "https://ludex-bev.pages.dev/update/manifest.json";

        private const string UninstallKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\Ludex";
        private const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
        private const string WebView2Client = "{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";

        public static string InstallDir
        {
            get
            {
                return Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "Programs", "Ludex");
            }
        }

        public static string DataDir
        {
            get
            {
                return Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "Ludex");
            }
        }

        public static string InstalledVersion()
        {
            using (var key = Registry.CurrentUser.OpenSubKey(UninstallKey))
                return key == null ? null : key.GetValue("DisplayVersion") as string;
        }

        public static string InstalledDir()
        {
            using (var key = Registry.CurrentUser.OpenSubKey(UninstallKey))
                return key == null ? null : key.GetValue("InstallLocation") as string;
        }

        public static bool AppRunning()
        {
            return Process.GetProcessesByName(AppName).Length > 0;
        }

        public static void CloseApp()
        {
            foreach (var process in Process.GetProcessesByName(AppName))
            {
                try
                {
                    process.CloseMainWindow();
                    if (!process.WaitForExit(6000)) process.Kill();
                }
                catch
                {
                    // Ignore a process we cannot close.
                }
            }
        }

        public static bool WebView2Installed()
        {
            try
            {
                using (var key = Registry.LocalMachine.OpenSubKey(
                    @"SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\" + WebView2Client))
                {
                    string v = key?.GetValue("pv") as string;
                    if (!string.IsNullOrEmpty(v) && v != "0.0.0.0") return true;
                }
                using (var key = Registry.CurrentUser.OpenSubKey(
                    @"SOFTWARE\Microsoft\EdgeUpdate\Clients\" + WebView2Client))
                {
                    string v = key?.GetValue("pv") as string;
                    if (!string.IsNullOrEmpty(v) && v != "0.0.0.0") return true;
                }
            }
            catch
            {
                // Registry probe failure: try to run the installer anyway.
                return true;
            }
            return false;
        }

        public static bool InstallWebView2Runtime()
        {
            try
            {
                string file = Path.Combine(Path.GetTempPath(), "LudexSetup", "WebView2Setup.exe");
                Directory.CreateDirectory(Path.GetDirectoryName(file));
                using (var http = new HttpClient())
                {
                    var bytes = http.GetByteArrayAsync("https://go.microsoft.com/fwlink/p/?LinkId=2124703")
                        .GetAwaiter().GetResult();
                    File.WriteAllBytes(file, bytes);
                }
                using (var process = Process.Start(new ProcessStartInfo(file, "/silent /install")
                {
                    UseShellExecute = false
                }))
                {
                    process.WaitForExit(600000);
                }
                return WebView2Installed();
            }
            catch
            {
                return false;
            }
        }

        public static async Task<ManifestInfo> FetchManifestAsync(CancellationToken token)
        {
            using (var http = NewHttpClient())
            {
                string url = ManifestUrl + "?t=" + DateTimeOffset.UtcNow.ToUnixTimeSeconds();
                string json = await http.GetStringAsync(url).ConfigureAwait(false);
                var data = new System.Web.Script.Serialization.JavaScriptSerializer()
                    .Deserialize<Dictionary<string, object>>(json);

                var info = new ManifestInfo();
                info.Version = Text(data, "version");
                info.Url = Text(data, "url");
                info.Sha256 = Text(data, "sha256").ToLowerInvariant();
                info.App = Text(data, "app");
                if (string.IsNullOrEmpty(info.App)) info.App = "Ludex.exe";
                if (data.ContainsKey("size") && data["size"] != null)
                    long.TryParse(Convert.ToString(data["size"]), out info.Size);

                if (info.Version.Length == 0 || info.Url.Length == 0 || info.Sha256.Length == 0)
                    throw new InvalidOperationException("The update manifest is not valid.");
                return info;
            }
        }

        private static string Text(Dictionary<string, object> data, string key)
        {
            return data.ContainsKey(key) ? Convert.ToString(data[key]) ?? "" : "";
        }

        private static string SetupVersion()
        {
            try
            {
                var attributes = System.Reflection.Assembly.GetExecutingAssembly().GetCustomAttributes(
                    typeof(System.Reflection.AssemblyInformationalVersionAttribute), false);
                if (attributes.Length > 0)
                {
                    string value = ((System.Reflection.AssemblyInformationalVersionAttribute)attributes[0])
                        .InformationalVersion;
                    if (!string.IsNullOrWhiteSpace(value)) return value;
                }
            }
            catch
            {
                // Fall back to the file version.
            }
            try
            {
                return System.Reflection.Assembly.GetExecutingAssembly().GetName().Version.ToString(3);
            }
            catch
            {
                return "0";
            }
        }

        private static HttpClient NewHttpClient()
        {
            var http = new HttpClient { Timeout = TimeSpan.FromMinutes(15) };
            http.DefaultRequestHeaders.UserAgent.ParseAdd("LudexSetup/" + SetupVersion());
            return http;
        }

        public static async Task RunInstallAsync(
            SetupOptions options,
            ManifestInfo manifest,
            Action<Dictionary<string, object>> report,
            CancellationToken token)
        {
            string tempDir = Path.Combine(Path.GetTempPath(), "LudexSetup", "payload");
            Directory.CreateDirectory(tempDir);
            string package = Path.Combine(tempDir, "Ludex-" + manifest.Version + ".zip");
            string part = package + ".part";

            // 1. Download.
            report(Progress("download", 0, "Connecting to the download server", null));
            await DownloadAsync(manifest.Url, part, manifest.Size, report, token).ConfigureAwait(false);

            report(Progress("verify", 0, "Checking the file signature", null));
            string hash = ComputeSha256(part);
            if (!string.Equals(hash, manifest.Sha256, StringComparison.OrdinalIgnoreCase))
            {
                File.Delete(part);
                throw new InvalidOperationException(
                    "The downloaded file does not match the published signature. Try again.");
            }
            File.Copy(part, package, true);
            File.Delete(part);
            report(Progress("verify", 100, "Signature OK", null));

            // 2. Extract.
            token.ThrowIfCancellationRequested();
            if (Directory.Exists(options.Dir) && !options.TestMode)
                RemoveDirectory(options.Dir);
            Directory.CreateDirectory(options.Dir);

            var entries = new List<ZipArchiveEntry>();
            using (var archive = ZipFile.OpenRead(package))
            {
                foreach (var entry in archive.Entries) entries.Add(entry);
                int index = 0;
                foreach (var entry in entries)
                {
                    token.ThrowIfCancellationRequested();
                    index++;
                    string target = Path.Combine(options.Dir, entry.FullName.Replace('/', '\\'));
                    if (entry.FullName.EndsWith("/")) continue;
                    Directory.CreateDirectory(Path.GetDirectoryName(target));
                    entry.ExtractToFile(target, true);
                    int percent = entries.Count == 0 ? 100 : (int)(index * 100.0 / entries.Count);
                    report(Progress("extract", percent,
                        "Unpacking " + Path.GetFileName(entry.FullName), null));
                }
            }
            File.Delete(package);

            string app = Path.Combine(options.Dir, manifest.App);
            if (!File.Exists(app))
                throw new InvalidOperationException("The package does not contain " + manifest.App + ".");

            token.ThrowIfCancellationRequested();

            // 3. Shortcuts, startup entry, uninstall entry.
            report(Progress("finalize", 0, "Creating shortcuts", null));

            if (!options.TestMode)
            {
                try
                {
                    File.Copy(Application.ExecutablePath,
                        Path.Combine(options.Dir, "unins.exe"), true);
                }
                catch
                {
                    // The setup can still finish without a copy of itself.
                }

                try
                {
                    string setupCopy = Path.Combine(options.Dir, "Ludex-Setup.exe");
                    if (!string.Equals(Path.GetFullPath(Application.ExecutablePath),
                            Path.GetFullPath(setupCopy), StringComparison.OrdinalIgnoreCase))
                        File.Copy(Application.ExecutablePath, setupCopy, true);
                }
                catch
                {
                    // The update can still download the setup next time.
                }

                if (options.DesktopShortcut)
                {
                    CreateShortcut(Path.Combine(DesktopDir, "Ludex.lnk"), app, options.Dir);
                }
                if (options.StartMenuShortcut)
                {
                    string programs = Path.Combine(
                        Environment.GetFolderPath(Environment.SpecialFolder.StartMenu), "Programs");
                    Directory.CreateDirectory(programs);
                    CreateShortcut(Path.Combine(programs, "Ludex.lnk"), app, options.Dir);
                }

                using (var key = Registry.CurrentUser.CreateSubKey(RunKey))
                {
                    if (options.AutoStart) key.SetValue(AppName, "\"" + app + "\"");
                    else if (key.GetValue(AppName) != null) key.DeleteValue(AppName, false);
                }

                long sizeKb = 0;
                try
                {
                    foreach (var file in Directory.GetFiles(options.Dir, "*", SearchOption.AllDirectories))
                        sizeKb += new FileInfo(file).Length / 1024;
                }
                catch
                {
                    // Size is only informative.
                }

                using (var key = Registry.CurrentUser.CreateSubKey(UninstallKey))
                {
                    key.SetValue("DisplayName", AppName);
                    key.SetValue("DisplayVersion", manifest.Version);
                    key.SetValue("Publisher", Publisher);
                    key.SetValue("InstallLocation", options.Dir);
                    key.SetValue("DisplayIcon", app);
                    key.SetValue("UninstallString", "\"" + Path.Combine(options.Dir, "unins.exe") + "\" --uninstall");
                    key.SetValue("QuietUninstallString", "\"" + Path.Combine(options.Dir, "unins.exe") + "\" --uninstall");
                    key.SetValue("NoModify", 1, RegistryValueKind.DWord);
                    key.SetValue("NoRepair", 1, RegistryValueKind.DWord);
                    if (sizeKb > 0 && sizeKb < int.MaxValue)
                        key.SetValue("EstimatedSize", (int)sizeKb, RegistryValueKind.DWord);
                }
            }

            report(Progress("done", 100, "Installed", null));
        }

        private static async Task DownloadAsync(
            string url,
            string part,
            long expectedSize,
            Action<Dictionary<string, object>> report,
            CancellationToken token)
        {
            using (var http = NewHttpClient())
            using (var response = await http
                .GetAsync(url, HttpCompletionOption.ResponseHeadersRead, token).ConfigureAwait(false))
            {
                response.EnsureSuccessStatusCode();
                long total = response.Content.Headers.ContentLength ?? expectedSize;
                using (var source = await response.Content.ReadAsStreamAsync().ConfigureAwait(false))
                using (var target = File.Create(part))
                {
                    var buffer = new byte[131072];
                    long received = 0;
                    var clock = Stopwatch.StartNew();
                    long lastBytes = 0;
                    double lastSeconds = 0;

                    while (true)
                    {
                        token.ThrowIfCancellationRequested();
                        int read = await source.ReadAsync(buffer, 0, buffer.Length, token)
                            .ConfigureAwait(false);
                        if (read <= 0) break;
                        await target.WriteAsync(buffer, 0, read, token).ConfigureAwait(false);
                        received += read;

                        double seconds = clock.Elapsed.TotalSeconds;
                        double speed = 0;
                        if (seconds - lastSeconds >= 0.25)
                        {
                            speed = (received - lastBytes) / Math.Max(0.001, seconds - lastSeconds);
                            lastBytes = received;
                            lastSeconds = seconds;
                        }
                        else
                        {
                            speed = lastSeconds > 0 ? (received - lastBytes) / Math.Max(0.001, seconds - lastSeconds) : 0;
                        }

                        int percent = total > 0 ? (int)Math.Min(99, received * 100.0 / total) : 0;
                        string detail = (total > 0
                            ? Megs(received) + " of " + Megs(total) + " MB"
                            : Megs(received) + " MB") + (speed > 0 ? "  ·  " + Megs((long)speed) + " MB/s" : "");
                        report(Progress("download", percent, detail, speed));
                    }
                }
            }
        }

        private static string Megs(long bytes)
        {
            return (bytes / (1024.0 * 1024.0)).ToString("0.0");
        }

        public static string ComputeSha256(string path)
        {
            using (var sha = SHA256.Create())
            using (var stream = File.OpenRead(path))
            {
                var hash = sha.ComputeHash(stream);
                var text = new System.Text.StringBuilder(hash.Length * 2);
                foreach (byte b in hash) text.Append(b.ToString("x2"));
                return text.ToString();
            }
        }

        private static string DesktopDir
        {
            get { return Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory); }
        }

        private static void CreateShortcut(string path, string target, string workingDirectory)
        {
            try
            {
                Type shellType = Type.GetTypeFromProgID("WScript.Shell");
                dynamic shell = Activator.CreateInstance(shellType);
                dynamic link = shell.CreateShortcut(path);
                link.TargetPath = target;
                link.WorkingDirectory = workingDirectory;
                link.Description = "Ludex, a desktop game library";
                link.IconLocation = target + ",0";
                link.Save();
            }
            catch
            {
                // Shortcuts are a convenience: do not fail the install.
            }
        }

        public static async Task RunUninstallAsync(
            bool purgeData,
            Action<Dictionary<string, object>> report,
            CancellationToken token)
        {
            report(Progress("remove", 5, "Closing Ludex", null));
            CloseApp();
            WaitForAppExit();

            string dir = InstalledDir() ?? InstallDir;
            report(Progress("remove", 25, "Removing program files", null));

            // Windows needs a moment to release the executable after the process exits,
            // so retry instead of leaving the folder behind.
            DeleteDirectoryRobust(dir);

            report(Progress("remove", 65, "Removing shortcuts", null));
            TryDelete(Path.Combine(DesktopDir, "Ludex.lnk"));
            string programs = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.StartMenu), "Programs");
            TryDelete(Path.Combine(programs, "Ludex.lnk"));

            report(Progress("remove", 82, "Cleaning the registry", null));
            try
            {
                using (var key = Registry.CurrentUser.OpenSubKey(RunKey, true))
                {
                    if (key != null && key.GetValue(AppName) != null) key.DeleteValue(AppName, false);
                }
                Registry.CurrentUser.DeleteSubKeyTree(UninstallKey, false);
            }
            catch
            {
                // Registry cleanup is best effort.
            }

            if (purgeData)
            {
                report(Progress("remove", 92, "Deleting library data", null));
                DeleteFolder(DataDir);
            }

            await Task.Delay(250, token).ConfigureAwait(false);
            report(Progress("done", 100, "Removed", null));
        }

        private static void WaitForAppExit()
        {
            var clock = System.Diagnostics.Stopwatch.StartNew();
            while (clock.ElapsedMilliseconds < 10000)
            {
                if (!AppRunning()) return;
                foreach (var process in Process.GetProcessesByName(AppName))
                {
                    try
                    {
                        if (!process.HasExited) process.Kill();
                    }
                    catch
                    {
                        // The process may already be gone.
                    }
                }
                Thread.Sleep(200);
            }
        }

        private static void DeleteDirectoryRobust(string path)
        {
            if (!Directory.Exists(path)) return;
            var clock = System.Diagnostics.Stopwatch.StartNew();
            while (clock.ElapsedMilliseconds < 20000)
            {
                if (!Directory.Exists(path)) return;
                ClearReadOnly(path);
                try
                {
                    Directory.Delete(path, true);
                    return;
                }
                catch
                {
                    // A file can still be locked by Windows: wait and retry.
                }
                Thread.Sleep(250);
            }

            // Last resort so that nothing stays on disk after the next restart.
            try
            {
                foreach (var file in Directory.GetFiles(path, "*", SearchOption.AllDirectories))
                    MoveFileEx(file, null, MoveFileDelayUntilReboot);
                TryDelete(path);
            }
            catch
            {
                // The folder is reported as removed even if a locked file stays.
            }
        }

        private static void ClearReadOnly(string path)
        {
            try
            {
                foreach (var file in Directory.GetFiles(path, "*", SearchOption.AllDirectories))
                {
                    try { File.SetAttributes(file, FileAttributes.Normal); } catch { }
                }
            }
            catch
            {
                // Attributes are best effort.
            }
        }

        private static void RemoveFile(string path)
        {
            try { File.Delete(path); } catch { }
        }

        private static void TryDelete(string path)
        {
            try
            {
                if (Directory.Exists(path)) Directory.Delete(path, true);
                else if (File.Exists(path)) File.Delete(path);
            }
            catch
            {
                // Ignore locked items.
            }
        }

        private static void DeleteFolder(string path)
        {
            if (!Directory.Exists(path)) return;
            foreach (var file in Directory.GetFiles(path, "*", SearchOption.AllDirectories))
                RemoveFile(file);
            foreach (var folder in Directory.GetDirectories(path, "*", SearchOption.AllDirectories))
                TryDelete(folder);
            TryDelete(path);
        }

        private static void RemoveDirectory(string path)
        {
            foreach (var file in Directory.GetFiles(path, "*", SearchOption.AllDirectories))
                RemoveFile(file);
            foreach (var folder in Directory.GetDirectories(path, "*", SearchOption.AllDirectories))
                TryDelete(folder);
            TryDelete(path);
        }

        private static Dictionary<string, object> Progress(string phase, int percent, string detail, double? speed)
        {
            var message = new Dictionary<string, object>
            {
                { "type", "progress" },
                { "phase", phase },
                { "percent", percent },
                { "detail", detail }
            };
            if (speed.HasValue) message["speed"] = speed.Value;
            return message;
        }
    }
}
