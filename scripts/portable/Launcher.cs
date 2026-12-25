using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

[assembly: AssemblyTitle("灵感")]
[assembly: AssemblyProduct("Inspiration Notes")]
[assembly: AssemblyDescription("灵感 · 免安装启动器")]

internal static class Launcher
{
    const string ProgramName = "Inspiration Notes.exe";
    const string Marker = ".inspiration-release";
    static readonly string Home = Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location);
    static readonly string Root = Path.Combine(Home, "Inspiration.runtime");
    static readonly string Current = Path.Combine(Root, "app");
    static readonly string Pending = Path.Combine(Root, "staging");
    static readonly string Previous = Path.Combine(Root, "previous");

    internal static Stream Resource(string name)
    {
        return Assembly.GetExecutingAssembly().GetManifestResourceStream(name);
    }

    internal sealed class Entry
    {
        internal string Hash, Name;
        internal long Size;
    }

    internal static List<Entry> Parse(string manifest)
    {
        var rows = manifest.TrimEnd('\n').Split('\n');
        var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var files = new List<Entry>();
        if (rows.Length < 4 || rows[0] != "InspirationNotes/1") throw new InvalidDataException();
        foreach (var row in rows.Skip(2))
        {
            var fields = row.Split('\t');
            long size;
            if (fields.Length != 3 || fields[0].Length != 64 || !fields[0].All(Uri.IsHexDigit)
                || !long.TryParse(fields[1], out size) || size < 0) throw new InvalidDataException();
            var name = fields[2];
            if (!names.Add(name) || string.Equals(name, Marker, StringComparison.OrdinalIgnoreCase) || name.Split('/').Any(part =>
                part.Length == 0 || part.EndsWith(".") || part.EndsWith(" ")
                || part.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0)) throw new InvalidDataException();
            files.Add(new Entry { Hash = fields[0], Name = name, Size = size });
        }
        if (!names.Contains(ProgramName) || !names.Contains("resources/app.asar")) throw new InvalidDataException();
        return files;
    }

    // Never traverse a junction inside the adjacent runtime. Only remove files
    // recorded in our own release, never recursively delete a user directory.
    static void CheckPath(string file)
    {
        try
        {
            if ((File.GetAttributes(file) & FileAttributes.ReparsePoint) != 0)
                throw new IOException("程序目录中有链接。请将启动器移至新的空文件夹。");
        }
        catch (FileNotFoundException) { }
        catch (DirectoryNotFoundException) { }
    }

    static string FileIn(string dir, string name)
    {
        foreach (var part in name.Split('/'))
        {
            dir = Path.Combine(dir, part);
            CheckPath(dir);
        }
        return dir;
    }

    static string ReadRelease(string dir)
    {
        CheckPath(dir);
        if (!Directory.Exists(dir)) return null;
        string file = FileIn(dir, Marker);
        if (!File.Exists(file) || new FileInfo(file).Length > 1024 * 1024)
            throw new IOException("程序文件夹中有无法识别的内容。请将启动器移至新的空文件夹。");
        return File.ReadAllText(file);
    }

    static void Clean(string dir)
    {
        CheckPath(dir);
        if (!Directory.Exists(dir)) return;
        if (!Directory.EnumerateFileSystemEntries(dir).Any()) { Directory.Delete(dir); return; }
        var files = Parse(ReadRelease(dir));
        var parents = new HashSet<string>();
        foreach (var item in files)
        {
            var file = FileIn(dir, item.Name);
            if (File.Exists(file)) File.Delete(file);
            for (string parent = Path.GetDirectoryName(file); parent != dir; parent = Path.GetDirectoryName(parent))
                parents.Add(parent);
        }
        foreach (string parent in parents.OrderByDescending(s => s.Length))
            if (Directory.Exists(parent) && !Directory.EnumerateFileSystemEntries(parent).Any()) Directory.Delete(parent);
        if (Directory.EnumerateFileSystemEntries(dir).Any(p => Path.GetFileName(p) != Marker))
            throw new IOException("程序目录中还有其他文件，已保留。请将启动器移至新的空文件夹。");
        File.Delete(Path.Combine(dir, Marker));
        Directory.Delete(dir);
    }

    static bool Matches(string file, Entry entry)
    {
        if (!File.Exists(file) || new FileInfo(file).Length != entry.Size) return false;
        using (var stream = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.Read, 131072, FileOptions.SequentialScan))
        using (var hash = new SHA256Cng())
            return BitConverter.ToString(hash.ComputeHash(stream)).Replace("-", "").Equals(entry.Hash, StringComparison.OrdinalIgnoreCase);
    }

    static void TryClean(string dir)
    {
        try { Clean(dir); }
        catch (InvalidDataException) { } // Leave unrecognized directories alone.
        catch (IOException) { } // The next launch retries cleanup of locked leftovers.
        catch (UnauthorizedAccessException) { }
    }

    static FileStream Lock()
    {
        var file = FileIn(Root, "launch.lock");
        for (int i = 0; ; i++)
        {
            try { return new FileStream(file, FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None); }
            catch (IOException e)
            {
                if ((e.HResult & 65535) != 32 || i >= 600) throw;
                Thread.Sleep(100);
            }
        }
    }

    // Match CommandLineToArgvW, including paths with spaces and trailing slashes.
    internal static string Quote(string value)
    {
        var result = new StringBuilder("\"");
        int slashes = 0;
        foreach (var c in value)
        {
            if (c == '\\') { slashes++; continue; }
            result.Append('\\', c == '"' ? slashes * 2 + 1 : slashes).Append(c);
            slashes = 0;
        }
        return result.Append('\\', slashes * 2).Append('"').ToString();
    }

    static void Start(string[] args, bool switching)
    {
        var start = new ProcessStartInfo(Path.Combine(Current, ProgramName), string.Join(" ", args.Select(Quote))) {
            UseShellExecute = false, WorkingDirectory = Current
        };
        start.EnvironmentVariables["PORTABLE_EXECUTABLE_DIR"] = Home;
        start.EnvironmentVariables["PORTABLE_EXECUTABLE_FILE"] = Assembly.GetExecutingAssembly().Location;
        start.EnvironmentVariables["PORTABLE_EXECUTABLE_APP_FILENAME"] = Path.GetFileNameWithoutExtension(ProgramName);
        // Electron creates its window hidden. Keep the startup window up until the
        // actual window appears, or a second instance finishes handing off a note.
        using (var app = Process.Start(start))
        {
            var wait = Stopwatch.StartNew();
            while (wait.ElapsedMilliseconds < 8000 && !app.WaitForExit(24))
            {
                try
                {
                    app.Refresh();
                    if (app.MainWindowHandle != IntPtr.Zero) return;
                }
                catch (InvalidOperationException)
                {
                    // A second instance can exit between the wait and the HWND query.
                    if (!app.HasExited) throw;
                    break;
                }
            }
            if (switching && app.HasExited && app.ExitCode != 0)
                throw new IOException("新版程序未能启动。请退出正在运行的灵感后重试。");
        }
    }

    static bool Running()
    {
        foreach (var app in Process.GetProcessesByName(Path.GetFileNameWithoutExtension(ProgramName)))
        using (app)
        {
            try
            {
                if (string.Equals(app.MainModule.FileName, Path.Combine(Current, ProgramName), StringComparison.OrdinalIgnoreCase))
                    return true;
            }
            catch (InvalidOperationException) { } // Process just exited.
            catch (System.ComponentModel.Win32Exception) { } // Other user's process.
        }
        return false;
    }

    static void CheckIdle()
    {
        if (Running()) throw new IOException("请先退出正在运行的灵感，再打开新版。笔记和原程序均已保留。");
    }

    static void Prepare(ProgressWindow ui, List<Entry> files, string manifest, string installed)
    {
        var reusable = installed == null ? new Dictionary<string, Entry>() : Parse(installed).ToDictionary(e => e.Name);
        Directory.CreateDirectory(Pending);
        File.WriteAllText(Path.Combine(Pending, Marker), manifest);
        long total = files.Sum(e => e.Size), done = 0;
        byte[] buffer = new byte[131072];
        using (var zip = new ZipArchive(Resource("payload"), ZipArchiveMode.Read))
        {
            foreach (var item in files)
            {
                ui.CheckCancel();
                string file = FileIn(Pending, item.Name);
                Directory.CreateDirectory(Path.GetDirectoryName(file));
                Entry prior;
                if (reusable.TryGetValue(item.Name, out prior) && prior.Hash == item.Hash)
                {
                    string old = FileIn(Current, item.Name);
                    if (Matches(old, item))
                    {
                        ui.Report("复用本地文件", done, total);
                        File.Copy(old, file);
                        done += item.Size;
                        continue;
                    }
                }
                var entry = zip.GetEntry(item.Name);
                if (entry == null || entry.Length != item.Size) throw new InvalidDataException();
                using (var input = entry.Open())
                using (var output = new FileStream(file, FileMode.CreateNew, FileAccess.Write, FileShare.None, buffer.Length))
                {
                    int n;
                    while ((n = input.Read(buffer, 0, buffer.Length)) != 0)
                    {
                        ui.CheckCancel();
                        if (output.Position + n > item.Size) throw new InvalidDataException();
                        output.Write(buffer, 0, n);
                        done += n;
                        ui.Report("解压程序文件", done, total);
                    }
                }
            }
        }
        foreach (var item in files)
        {
            ui.CheckCancel();
            ui.Report("校验程序文件", done, total);
            if (!Matches(FileIn(Pending, item.Name), item)) throw new InvalidDataException();
            done += item.Size;
        }
        ui.CheckCancel();
    }

    static void Switch(ProgressWindow ui, string[] args, bool upgrade)
    {
        ui.BeginSwitch();
        CheckIdle();
        if (upgrade) Directory.Move(Current, Previous);
        try
        {
            Directory.Move(Pending, Current);
            try { Start(args, true); }
            catch { Directory.Move(Current, Pending); throw; }
        }
        catch
        {
            if (upgrade && !Directory.Exists(Current)) Directory.Move(Previous, Current);
            throw;
        }
        if (upgrade) TryClean(Previous);
    }

    internal static int Run(string[] args)
    {
        string manifest;
        using (var reader = new StreamReader(Resource("index"))) manifest = reader.ReadToEnd();
        var files = Parse(manifest);
        CheckPath(Root);
        Directory.CreateDirectory(Root);
        using (Lock())
        {
            CheckPath(Previous);
            CheckPath(Current);
            // A power loss may have interrupted the pair of directory renames.
            if (!Directory.Exists(Current) && Directory.Exists(Previous))
            {
                Parse(ReadRelease(Previous));
                Directory.Move(Previous, Current);
            }
            string installed = ReadRelease(Current);
            bool cached = manifest == installed;
            if (Running())
            {
                if (!cached || !files.All(item => Matches(FileIn(Current, item.Name), item)))
                    throw new IOException("请先退出正在运行的灵感，再打开新版。笔记和原程序均已保留。");
                Start(args, false);
                return 0;
            }
            // Verify the existing files while the small startup window is created.
            var verified = cached ? Task.Run(() => files.All(item => Matches(FileIn(Current, item.Name), item))) : null;
            var title = installed == null ? "正在准备灵感" : cached ? "正在启动灵感" : "正在升级灵感";
            var version = manifest.Split('\n')[1];
            var from = installed == null ? null : installed.Split('\n').ElementAtOrDefault(1);
            var detail = installed == null ? "首次启动   ·   v" + version :
                from != version ? "版本升级   ·   v" + version : "更新程序   ·   v" + version;
            try
            {
                using (var ui = new ProgressWindow(title, detail))
                    ui.Run(() => {
                        if (cached)
                        {
                            if (verified.GetAwaiter().GetResult())
                            {
                                Start(args, false);
                                TryClean(Previous);
                                return;
                            }
                            ui.Repair();
                        }
                        Clean(Pending);
                        Clean(Previous);
                        Prepare(ui, files, manifest, installed);
                        Switch(ui, args, installed != null);
                    });
            }
            finally { TryClean(Pending); }
            return 0;
        }
    }

    [STAThread]
    static int Main(string[] args)
    {
        try { return Run(args); }
        catch (OperationCanceledException) { return 2; }
        catch (Exception err)
        {
            string message = err is InvalidDataException ? "程序文件校验失败，请重新获取完整的免安装版。" :
                err is UnauthorizedAccessException ? "无法写入程序目录。请把 EXE 移到可写的本地文件夹，再试一次。" :
                (err.HResult & 65535) == 112 ? "可用空间不足，请清理磁盘空间后重试。" : err.Message;
            MessageBox.Show(message, "灵感 · 启动未完成", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return 1;
        }
    }
}
