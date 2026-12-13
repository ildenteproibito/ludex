using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace LudexSetup
{
    internal sealed class SetupForm : Form
    {
        private const int WM_NCLBUTTONDOWN = 0xA1;
        private const int HTCAPTION = 0x2;

        [DllImport("user32.dll")]
        private static extern bool ReleaseCapture();

        [DllImport("user32.dll", CharSet = CharSet.Auto)]
        private static extern IntPtr SendMessage(IntPtr hWnd, int msg, IntPtr wParam, IntPtr lParam);

        [DllImport("dwmapi.dll")]
        private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);

        private readonly WebView2 web;
        private readonly bool uninstallMode;
        private readonly SetupOptions options;
        private readonly JavaScriptSerializer json = new JavaScriptSerializer();
        private CancellationTokenSource cancellation;
        private bool busy;
        private bool readyToClose;

        public SetupForm(bool uninstall, SetupOptions options)
        {
            this.uninstallMode = uninstall;
            this.options = options;

            Text = uninstall ? "Uninstall Ludex" : "Ludex Setup";
            FormBorderStyle = FormBorderStyle.None;
            StartPosition = FormStartPosition.CenterScreen;
            ClientSize = new Size(920, 620);
            MinimumSize = new Size(920, 620);
            MaximumSize = new Size(920, 620);
            BackColor = Color.FromArgb(7, 9, 8);
            DoubleBuffered = true;
            ShowInTaskbar = true;
            ShowIcon = true;

            try
            {
                using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("LudexSetup.icon"))
                {
                    if (stream != null) Icon = new Icon(stream);
                }
            }
            catch
            {
                // The exe icon is a fine fallback.
            }

            web = new WebView2
            {
                Dock = DockStyle.Fill,
                DefaultBackgroundColor = Color.FromArgb(7, 9, 8)
            };
            Controls.Add(web);

            Load += async (s, e) => await StartAsync();
            Shown += (s, e) => RoundCorners();
            FormClosing += OnFormClosing;
        }

        private void RoundCorners()
        {
            try
            {
                int preference = 1;
                DwmSetWindowAttribute(Handle, 33, ref preference, sizeof(int));
            }
            catch
            {
                // Older Windows: the window has square corners by default.
            }
        }

        private async Task StartAsync()
        {
            try
            {
                string userData = Path.Combine(Path.GetTempPath(), "LudexSetup", "webview");
                Directory.CreateDirectory(userData);
                var environment = await CoreWebView2Environment.CreateAsync(null, userData);
                await web.EnsureCoreWebView2Async(environment);

                var settings = web.CoreWebView2.Settings;
                settings.AreDefaultContextMenusEnabled = false;
                settings.AreDevToolsEnabled = false;
                settings.IsStatusBarEnabled = false;
                settings.AreBrowserAcceleratorKeysEnabled = false;
                settings.IsZoomControlEnabled = false;
                settings.IsPasswordAutosaveEnabled = false;
                settings.IsGeneralAutofillEnabled = false;

                web.CoreWebView2.SetVirtualHostNameToFolderMapping(
                    "ludex.setup", ExtractUi(), CoreWebView2HostResourceAccessKind.Allow);
                web.CoreWebView2.WebMessageReceived += OnMessage;
                web.CoreWebView2.Navigate("https://ludex.setup/index.html");
            }
            catch (Exception ex)
            {
                MessageBox.Show("Ludex Setup could not start its interface.\r\n\r\n" + ex.Message,
                    "Ludex Setup", MessageBoxButtons.OK, MessageBoxIcon.Error);
                Close();
            }
        }

        private static string ExtractUi()
        {
            string dir = Path.Combine(Path.GetTempPath(), "LudexSetup", "ui");
            Directory.CreateDirectory(dir);
            var assembly = Assembly.GetExecutingAssembly();
            var map = new Dictionary<string, string>
            {
                { "LudexSetup.ui.index.html", "index.html" },
                { "LudexSetup.ui.app.css", "app.css" },
                { "LudexSetup.ui.app.js", "app.js" },
                { "LudexSetup.ui.icon.png", "icon.png" }
            };
            foreach (var pair in map)
            {
                using (var stream = assembly.GetManifestResourceStream(pair.Key))
                {
                    if (stream == null) continue;
                    using (var file = File.Create(Path.Combine(dir, pair.Value)))
                        stream.CopyTo(file);
                }
            }
            // Cache busting: WebView2 keeps the old files when the path is the same.
            string index = Path.Combine(dir, "index.html");
            string stamp = DateTime.UtcNow.Ticks.ToString();
            string html = File.ReadAllText(index)
                .Replace("href=\"app.css\"", "href=\"app.css?v=" + stamp + "\"")
                .Replace("src=\"app.js\"", "src=\"app.js?v=" + stamp + "\"")
                .Replace("src=\"icon.png\"", "src=\"icon.png?v=" + stamp + "\"");
            File.WriteAllText(index, html);
            return dir;
        }

        private void OnMessage(object sender, CoreWebView2WebMessageReceivedEventArgs args)
        {
            Dictionary<string, object> message;
            try
            {
                message = json.Deserialize<Dictionary<string, object>>(args.WebMessageAsJson);
            }
            catch
            {
                return;
            }
            if (message == null) return;

            string action = message.ContainsKey("action") ? Convert.ToString(message["action"]) : "";
            switch (action)
            {
                case "ready":
                    SendState();
                    _ = PrefetchAsync();
                    break;
                case "browse":
                    BrowseFolder();
                    break;
                case "install":
                    _ = RunInstall(message);
                    break;
                case "uninstall":
                    _ = RunUninstall(message);
                    break;
                case "cancel":
                    if (cancellation != null) cancellation.Cancel();
                    break;
                case "launch":
                    LaunchApp();
                    break;
                case "openFolder":
                    OpenFolder(Convert.ToString(Get(message, "path")) ?? Installer.InstallDir);
                    break;
                case "closeApp":
                    Installer.CloseApp();
                    SendState();
                    break;
                case "openUrl":
                    OpenUrl(Convert.ToString(Get(message, "url")));
                    break;
                case "minimize":
                    WindowState = FormWindowState.Minimized;
                    break;
                case "drag":
                    DragWindow();
                    break;
                case "close":
                    Close();
                    break;
            }
        }

        private async Task PrefetchAsync()
        {
            try
            {
                var manifest = await Installer.FetchManifestAsync(CancellationToken.None);
                Post(new Dictionary<string, object>
                {
                    { "type", "manifest" },
                    { "version", manifest.Version },
                    { "size", manifest.Size }
                });
            }
            catch
            {
                Post(new Dictionary<string, object> { { "type", "manifestError" } });
            }
        }

        private static object Get(Dictionary<string, object> message, string key)
        {
            return message.ContainsKey(key) ? message[key] : null;
        }

        private void SendState()
        {
            var state = new Dictionary<string, object>
            {
                { "type", "state" },
                { "mode", uninstallMode ? "uninstall" : "install" },
                { "dir", options.Dir },
                { "defaultDir", Installer.InstallDir },
                { "installedVersion", Installer.InstalledVersion() },
                { "installedDir", Installer.InstalledDir() },
                { "running", Installer.AppRunning() },
                { "testMode", options.TestMode },
                { "dataDir", Installer.DataDir },
                { "os", Environment.OSVersion.VersionString },
                { "arch", Environment.Is64BitOperatingSystem ? "64-bit" : "32-bit" },
                { "webview2", Installer.WebView2Installed() }
            };
            Post(state);
        }

        private async Task RunInstall(Dictionary<string, object> message)
        {
            if (busy) return;
            busy = true;

            string dir = Convert.ToString(Get(message, "dir"));
            if (!string.IsNullOrWhiteSpace(dir)) options.Dir = dir;
            options.DesktopShortcut = Flag(message, "desktop", true);
            options.StartMenuShortcut = Flag(message, "startMenu", true);
            options.AutoStart = Flag(message, "autoStart", false);

            cancellation = new CancellationTokenSource();
            Post(new Dictionary<string, object> { { "type", "busy" }, { "value", true } });

            try
            {
                Post(Progress("prepare", 0, "Reading the latest release", null));
                var manifest = await Installer.FetchManifestAsync(cancellation.Token);
                Post(new Dictionary<string, object>
                {
                    { "type", "manifest" },
                    { "version", manifest.Version },
                    { "size", manifest.Size }
                });

                if (Installer.AppRunning() && !options.TestMode)
                {
                    Post(new Dictionary<string, object> { { "type", "appRunning" } });
                    Installer.CloseApp();
                }

                await Installer.RunInstallAsync(options, manifest, Report, cancellation.Token);
                Post(new Dictionary<string, object>
                {
                    { "type", "finished" },
                    { "version", manifest.Version },
                    { "dir", options.Dir },
                    { "testMode", options.TestMode }
                });
            }
            catch (OperationCanceledException)
            {
                Post(new Dictionary<string, object> { { "type", "cancelled" } });
            }
            catch (Exception ex)
            {
                Post(new Dictionary<string, object> { { "type", "error" }, { "message", ex.Message } });
            }
            finally
            {
                busy = false;
                Post(new Dictionary<string, object> { { "type", "busy" }, { "value", false } });
            }
        }

        private async Task RunUninstall(Dictionary<string, object> message)
        {
            if (busy) return;
            busy = true;
            cancellation = new CancellationTokenSource();
            Post(new Dictionary<string, object> { { "type", "busy" }, { "value", true } });

            try
            {
                await Installer.RunUninstallAsync(Flag(message, "data", false), Report,
                    cancellation.Token);
                Post(new Dictionary<string, object> { { "type", "removed" } });
            }
            catch (OperationCanceledException)
            {
                Post(new Dictionary<string, object> { { "type", "cancelled" } });
            }
            catch (Exception ex)
            {
                Post(new Dictionary<string, object> { { "type", "error" }, { "message", ex.Message } });
            }
            finally
            {
                busy = false;
                Post(new Dictionary<string, object> { { "type", "busy" }, { "value", false } });
            }
        }

        private static bool Flag(Dictionary<string, object> message, string key, bool fallback)
        {
            object value = Get(message, key);
            if (value is bool b) return b;
            if (value == null) return fallback;
            bool parsed;
            return bool.TryParse(Convert.ToString(value), out parsed) ? parsed : fallback;
        }

        private void Report(Dictionary<string, object> message)
        {
            Post(message);
        }

        private void Post(Dictionary<string, object> message)
        {
            if (IsDisposed) return;
            if (InvokeRequired)
            {
                try { BeginInvoke(new Action(() => Post(message))); } catch { }
                return;
            }
            try
            {
                web?.CoreWebView2?.PostWebMessageAsJson(json.Serialize(message));
            }
            catch
            {
                // The window is closing.
            }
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

        private void BrowseFolder()
        {
            using (var dialog = new FolderBrowserDialog())
            {
                dialog.Description = "Choose the folder where Ludex will be installed.";
                dialog.ShowNewFolderButton = true;
                if (Directory.Exists(options.Dir)) dialog.SelectedPath = options.Dir;
                if (dialog.ShowDialog(this) == DialogResult.OK)
                {
                    options.Dir = dialog.SelectedPath;
                    Post(new Dictionary<string, object> { { "type", "dir" }, { "dir", options.Dir } });
                }
            }
        }

        private void LaunchApp()
        {
            string exe = Path.Combine(options.Dir, "Ludex.exe");
            if (!File.Exists(exe)) exe = Path.Combine(Installer.InstallDir, "Ludex.exe");
            try
            {
                if (File.Exists(exe)) Process.Start(exe);
                else OpenFolder(options.Dir);
            }
            catch
            {
                OpenFolder(options.Dir);
            }
        }

        private static void OpenFolder(string path)
        {
            try
            {
                if (Directory.Exists(path)) Process.Start("explorer.exe", "\"" + path + "\"");
            }
            catch
            {
                // Explorer may refuse a path outside the user profile.
            }
        }

        private static void OpenUrl(string url)
        {
            if (string.IsNullOrWhiteSpace(url)) return;
            try
            {
                if (url.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
                    Process.Start(url);
            }
            catch
            {
                // Ignore a browser that refuses to open.
            }
        }

        private void DragWindow()
        {
            ReleaseCapture();
            SendMessage(Handle, WM_NCLBUTTONDOWN, (IntPtr)HTCAPTION, IntPtr.Zero);
        }

        private void OnFormClosing(object sender, FormClosingEventArgs e)
        {
            if (busy && !readyToClose)
            {
                var answer = MessageBox.Show(
                    "The installation is running. Close the window anyway?",
                    "Ludex Setup", MessageBoxButtons.YesNo, MessageBoxIcon.Question);
                if (answer == DialogResult.No)
                {
                    e.Cancel = true;
                    return;
                }
                if (cancellation != null) cancellation.Cancel();
                readyToClose = true;
                e.Cancel = true;
                Close();
            }
        }
    }
}
