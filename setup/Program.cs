using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

namespace LudexSetup
{
    internal static class Program
    {
        private static readonly string LibDir = Path.Combine(
            Path.GetTempPath(), "LudexSetup", "lib");
        private static readonly object ExtractLock = new object();

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern bool SetDllDirectory(string path);

        [STAThread]
        private static void Main(string[] args)
        {
            AppDomain.CurrentDomain.AssemblyResolve += ResolveManaged;

            string exe = Application.ExecutablePath;
            bool uninstall = Has(args, "--uninstall") ||
                string.Equals(Path.GetFileName(exe), "unins.exe", StringComparison.OrdinalIgnoreCase);
            bool internalRun = Has(args, "--internal");
            string dirArg = Value(args, "--dir");
            bool testMode = Has(args, "--test");

            // A running setup cannot delete itself: copy to temp and continue there.
            if (uninstall && !internalRun &&
                (IsInside(exe, Installer.InstallDir) || IsInside(exe, Installer.InstalledDir())))

            {
                try
                {
                    string tempExe = Path.Combine(Path.GetTempPath(), "LudexSetup", "Ludex-Setup.exe");
                    Directory.CreateDirectory(Path.GetDirectoryName(tempExe));
                    File.Copy(exe, tempExe, true);
                    var info = new ProcessStartInfo(tempExe, "--uninstall --internal");
                    Process.Start(info);
                    return;
                }
                catch
                {
                    // Fall through: delete what we can.
                }
            }

            ExtractNative();
            SetDllDirectory(LibDir);

            using (var mutex = new Mutex(true, "LudexSetup.SingleInstance", out bool first))
            {
                if (!first)
                {
                    MessageBox.Show("Ludex Setup is already open.", "Ludex Setup",
                        MessageBoxButtons.OK, MessageBoxIcon.Information);
                    return;
                }

                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);

                if (!Installer.WebView2Installed())
                {
                    if (!Installer.InstallWebView2Runtime())
                    {
                        MessageBox.Show(
                            "Ludex Setup needs the Microsoft WebView2 Runtime and could not install it.\r\n" +
                            "Install it from https://developer.microsoft.com/microsoft-edge/webview2/ and run the setup again.",
                            "Ludex Setup", MessageBoxButtons.OK, MessageBoxIcon.Error);
                        return;
                    }
                }

                var options = new SetupOptions
                {
                    Dir = string.IsNullOrWhiteSpace(dirArg) ? Installer.InstallDir : dirArg,
                    TestMode = testMode
                };

                Application.Run(new SetupForm(uninstall, options));
            }
        }

        private static bool Has(string[] args, string name)
        {
            foreach (var a in args)
                if (string.Equals(a, name, StringComparison.OrdinalIgnoreCase)) return true;
            return false;
        }

        private static string Value(string[] args, string name)
        {
            for (int i = 0; i < args.Length - 1; i++)
                if (string.Equals(args[i], name, StringComparison.OrdinalIgnoreCase)) return args[i + 1];
            return null;
        }

        private static bool IsInside(string path, string folder)
        {
            try
            {
                string a = Path.GetFullPath(path).TrimEnd('\\').ToLowerInvariant();
                string b = Path.GetFullPath(folder).TrimEnd('\\').ToLowerInvariant();
                return a.StartsWith(b + "\\", StringComparison.Ordinal);
            }
            catch
            {
                return false;
            }
        }

        private static Assembly ResolveManaged(object sender, ResolveEventArgs args)
        {
            string simple = new AssemblyName(args.Name).Name;
            string resource = "LudexSetup.managed." + simple + ".dll";
            using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream(resource))
            {
                if (stream == null) return null;
                var buffer = new byte[stream.Length];
                int read = 0;
                while (read < buffer.Length)
                {
                    int n = stream.Read(buffer, read, buffer.Length - read);
                    if (n <= 0) break;
                    read += n;
                }
                return Assembly.Load(buffer);
            }
        }

        private static void ExtractNative()
        {
            lock (ExtractLock)
            {
                Directory.CreateDirectory(LibDir);
                string target = Path.Combine(LibDir, "WebView2Loader.dll");
                if (File.Exists(target)) return;
                using (var stream = Assembly.GetExecutingAssembly()
                    .GetManifestResourceStream("LudexSetup.native.WebView2Loader.dll"))
                {
                    if (stream == null) return;
                    using (var file = File.Create(target)) stream.CopyTo(file);
                }
            }
        }
    }
}
