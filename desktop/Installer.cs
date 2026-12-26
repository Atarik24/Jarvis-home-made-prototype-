using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Win32;

internal static class Program {
    internal static readonly string Target = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "JARVIS");
    internal static readonly string Marker = Path.Combine(Target, ".jarvis-install");
    internal static readonly string StartLink = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "JARVIS.lnk");
    internal static readonly string DesktopLink = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "JARVIS.lnk");
    internal const string RegistryPath = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\JARVIS";

    [STAThread]
    static void Main(string[] args) {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
#if UNINSTALLER
        try {
            if (args.Length == 2 && args[0] == "--cleanup") {
                int pid;
                if (Int32.TryParse(args[1], out pid)) {
                    try { Process.GetProcessById(pid).WaitForExit(15000); } catch (ArgumentException) { }
                }
                if (!File.Exists(Marker)) throw new IOException("Folder instalasi tidak dikenali.");
                if ((File.GetAttributes(Target) & FileAttributes.ReparsePoint) != 0) throw new IOException("Folder instalasi tidak valid.");
                Directory.Delete(Target, true);
                if (File.Exists(StartLink)) File.Delete(StartLink);
                if (File.Exists(DesktopLink)) File.Delete(DesktopLink);
                Registry.CurrentUser.DeleteSubKeyTree(RegistryPath, false);
                MessageBox.Show("JARVIS berhasil dihapus. Data pengguna tetap disimpan di LocalAppData\\JARVIS.", "JARVIS", MessageBoxButtons.OK);
                return;
            }
            if (MessageBox.Show("Hapus aplikasi JARVIS? Data pengguna akan tetap disimpan.", "Hapus JARVIS", MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return;
            string copy = Path.Combine(Path.GetTempPath(), "JARVIS-remove-" + Guid.NewGuid().ToString("N") + ".exe");
            File.Copy(Assembly.GetExecutingAssembly().Location, copy);
            Process.Start(copy, "--cleanup " + Process.GetCurrentProcess().Id);
        } catch (Exception ex) { MessageBox.Show(ex.Message, "JARVIS", MessageBoxButtons.OK, MessageBoxIcon.Error); }
#else
        Application.Run(new SetupForm());
#endif
    }

#if !UNINSTALLER
    internal static void Install(bool desktop, Action<int> progress) {
        if (Directory.Exists(Target) && !File.Exists(Marker) && Directory.GetFileSystemEntries(Target).Length != 0)
            throw new IOException("Folder tujuan sudah ada dan bukan instalasi JARVIS.");
        if (Directory.Exists(Target) && (File.GetAttributes(Target) & FileAttributes.ReparsePoint) != 0)
            throw new IOException("Folder tujuan tidak valid.");
        Directory.CreateDirectory(Target);
        File.WriteAllText(Marker, "JARVIS 1.0");
        using (Stream stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("JarvisPayload")) {
            if (stream == null) throw new IOException("Payload instalasi tidak ditemukan.");
            using (ZipArchive zip = new ZipArchive(stream, ZipArchiveMode.Read)) {
                string prefix = Path.GetFullPath(Target) + Path.DirectorySeparatorChar;
                int done = 0;
                foreach (ZipArchiveEntry entry in zip.Entries) {
                    string path = Path.GetFullPath(Path.Combine(Target, entry.FullName));
                    if (!path.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)) throw new IOException("Path instalasi tidak valid.");
                    if (String.IsNullOrEmpty(entry.Name)) Directory.CreateDirectory(path);
                    else {
                        Directory.CreateDirectory(Path.GetDirectoryName(path));
                        using (Stream input = entry.Open())
                        using (FileStream output = File.Create(path)) input.CopyTo(output);
                    }
                    progress((++done * 100) / zip.Entries.Count);
                }
            }
        }
        string exe = Path.Combine(Target, "JARVIS.exe");
        CreateLink(StartLink, exe);
        if (desktop) CreateLink(DesktopLink, exe);
        using (RegistryKey key = Registry.CurrentUser.CreateSubKey(RegistryPath)) {
            key.SetValue("DisplayName", "JARVIS"); key.SetValue("DisplayVersion", "1.0.0");
            key.SetValue("InstallLocation", Target); key.SetValue("DisplayIcon", exe);
            key.SetValue("UninstallString", "\"" + Path.Combine(Target, "Uninstall-JARVIS.exe") + "\"");
            key.SetValue("NoModify", 1, RegistryValueKind.DWord); key.SetValue("NoRepair", 1, RegistryValueKind.DWord);
        }
    }
    static void CreateLink(string path, string exe) {
        Directory.CreateDirectory(Path.GetDirectoryName(path));
        Type type = Type.GetTypeFromProgID("WScript.Shell");
        object shell = Activator.CreateInstance(type);
        dynamic link = ((dynamic)shell).CreateShortcut(path);
        link.TargetPath = exe; link.WorkingDirectory = Target; link.IconLocation = exe + ",0"; link.Save();
        Marshal.FinalReleaseComObject(link); Marshal.FinalReleaseComObject(shell);
    }
#endif
}

#if !UNINSTALLER
internal sealed class SetupForm : Form {
    readonly Button install = new Button();
    readonly CheckBox shortcut = new CheckBox();
    readonly CheckBox launch = new CheckBox();
    readonly ProgressBar bar = new ProgressBar();
    readonly Label status = new Label();
    bool complete;
    internal SetupForm() {
        Text = "JARVIS Setup"; ClientSize = new Size(500, 300); FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = false; StartPosition = FormStartPosition.CenterScreen; BackColor = Color.FromArgb(10, 25, 35);
        ForeColor = Color.FromArgb(216, 239, 247); Font = new Font("Segoe UI", 10);
        Label title = new Label { Text = "JARVIS", Font = new Font("Segoe UI", 26, FontStyle.Regular), ForeColor = Color.FromArgb(67, 224, 245), AutoSize = true, Location = new Point(24, 19) };
        Controls.Add(title);
        Controls.Add(new Label { Text = "Instalasi Personal Intelligence untuk Windows", AutoSize = true, Location = new Point(27, 76) });
        shortcut.Text = "Buat shortcut di Desktop"; shortcut.Checked = true; shortcut.AutoSize = true; shortcut.Location = new Point(28, 118); Controls.Add(shortcut);
        launch.Text = "Buka JARVIS setelah instalasi"; launch.Checked = true; launch.AutoSize = true; launch.Location = new Point(28, 148); Controls.Add(launch);
        bar.Location = new Point(28, 190); bar.Size = new Size(444, 12); Controls.Add(bar);
        status.Text = "Siap dipasang untuk pengguna Windows ini."; status.AutoSize = true; status.Location = new Point(28, 210); Controls.Add(status);
        install.Text = "Pasang JARVIS"; install.Size = new Size(150, 35); install.Location = new Point(322, 251);
        install.BackColor = Color.FromArgb(67, 224, 245); install.ForeColor = Color.FromArgb(6, 34, 44); install.FlatStyle = FlatStyle.Flat;
        install.Click += async (s, e) => {
            if (complete) { if (launch.Checked) Process.Start(Path.Combine(Program.Target, "JARVIS.exe")); Close(); return; }
            install.Enabled = false; shortcut.Enabled = false; launch.Enabled = false; status.Text = "Memasang JARVIS…";
            try {
                bool makeShortcut = shortcut.Checked;
                await Task.Run(() => Program.Install(makeShortcut, n => BeginInvoke((Action)(() => bar.Value = n))));
                complete = true; status.Text = "Instalasi selesai."; install.Text = "Selesai";
            } catch (Exception ex) { status.Text = "Instalasi gagal."; MessageBox.Show(ex.Message, "JARVIS", MessageBoxButtons.OK, MessageBoxIcon.Error); }
            install.Enabled = true; launch.Enabled = true; shortcut.Enabled = !complete;
        };
        Controls.Add(install);
    }
}
#endif
