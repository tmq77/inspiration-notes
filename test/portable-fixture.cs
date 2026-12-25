// Substitute only the presentation layer in the command-line integration test.
using System;
using System.IO;
using System.Text;

internal sealed class ProgressWindow : IDisposable
{
    public ProgressWindow(string title, string detail) { if (title != "正在启动灵感") Console.WriteLine(title); }
    public void Repair() { Console.WriteLine("正在修复灵感"); }
    public void CheckCancel() { }
    public void Report(string message, long count, long total) { }
    public void BeginSwitch()
    {
        if (Environment.GetEnvironmentVariable("NOTES_TEST_CANCEL") == "1") throw new OperationCanceledException();
    }
    public void Run(Action action) { action(); }
    public void Dispose() { }
}

internal static class Probe
{
    static int Main(string[] args)
    {
        Console.OutputEncoding = new UTF8Encoding(false);
        try { return Launcher.Run(args); }
        catch (OperationCanceledException) { return 2; }
        catch (InvalidDataException) { return 3; }
        catch (IOException) { return 4; }
    }
}

internal static class Sample
{
    static int Main(string[] args)
    {
        if (args.Length > 0 && args[0] == "fail") return 5;
        if (args.Length > 0 && args[0] == "handoff")
        {
            System.Threading.Thread.Sleep(int.Parse(args[1]));
            return 0;
        }
        File.WriteAllLines(Path.Combine(Environment.GetEnvironmentVariable("PORTABLE_EXECUTABLE_DIR"), "args.txt"), args);
        return 0;
    }
}
