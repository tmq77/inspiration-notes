using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Diagnostics;
using System.Threading.Tasks;
using System.Windows.Forms;

internal sealed class ProgressWindow : Form
{
    readonly Bitmap mark;
    readonly float scale;
    readonly Timer refresh = new Timer { Interval = 32 };
    readonly Stopwatch animation = Stopwatch.StartNew();
    readonly Button cancel = new Button();
    volatile string stage = "正在检查本地文件";
    volatile int percent;
    volatile bool cancelled;
    bool switching, finished, opening;
    Exception failure;

    public ProgressWindow(string title, string release)
    {
        Text = AccessibleName = title;
        opening = title == "正在启动灵感";
        AccessibleDescription = release;
        FormBorderStyle = FormBorderStyle.None;
        StartPosition = FormStartPosition.CenterScreen;
        BackColor = Color.FromArgb(252, 253, 253);
        DoubleBuffered = true;
        AutoScaleMode = AutoScaleMode.None;
        using (var g = CreateGraphics()) scale = g.DpiX / 96f;
        ClientSize = new Size(Px(288), Px(116));
        using (var path = Rounded(0, 0, Width, Height, Px(16))) Region = new Region(path);
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        using (var stream = Launcher.Resource("logo"))
        using (var logo = Image.FromStream(stream)) mark = new Bitmap(logo);
        cancel.Text = "取消";
        cancel.FlatStyle = FlatStyle.Flat;
        cancel.FlatAppearance.BorderSize = 0;
        cancel.BackColor = Color.Transparent;
        cancel.FlatAppearance.MouseOverBackColor = Color.FromArgb(236, 231, 215);
        cancel.ForeColor = Color.FromArgb(71, 91, 80);
        cancel.Font = new Font("Microsoft YaHei UI", 9);
        cancel.Bounds = new Rectangle(Px(222), Px(32), Px(46), Px(26));
        cancel.Visible = !opening;
        cancel.Click += (s, e) => Close();
        Controls.Add(cancel);
        CancelButton = cancel;
        refresh.Tick += (s, e) => Invalidate();
    }

    int Px(float value) { return (int)Math.Round(scale * value); }

    static GraphicsPath Rounded(float x, float y, float w, float h, float r)
    {
        var p = new GraphicsPath();
        float d = 2 * r;
        p.AddArc(x, y, d, d, 180, 90);
        p.AddArc(x + w - d, y, d, d, 270, 90);
        p.AddArc(x + w - d, y + h - d, d, d, 0, 90);
        p.AddArc(x, y + h - d, d, d, 90, 90);
        p.CloseFigure();
        return p;
    }

    void LabelAt(Graphics g, string text, int x, int y, int size, Color ink, bool bold = false)
    {
        using (var font = new Font("Microsoft YaHei UI", Px(size), bold ? FontStyle.Bold : FontStyle.Regular, GraphicsUnit.Pixel))
            TextRenderer.DrawText(g, text, font, new Point(Px(x), Px(y)), ink, TextFormatFlags.NoPadding);
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics;
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.InterpolationMode = InterpolationMode.HighQualityBicubic;
        var jade = Color.FromArgb(12, 115, 89);
        using (var border = Rounded(.5f, .5f, Width - 1, Height - 1, Px(16)))
        using (var pen = new Pen(Color.FromArgb(214, 225, 222))) g.DrawPath(pen, border);
        g.DrawImage(mark, Px(23), Px(24), Px(44), Px(44));
        LabelAt(g, opening ? "灵感" : Text, 80, 22, 17, Color.FromArgb(25, 42, 39), true);
        int value = percent;
        string status = opening ? "正在打开工作台" : stage + "  ·  " + value + "%";
        LabelAt(g, status, 81, 49, 12, Color.FromArgb(88, 105, 101));
        using (var track = Rounded(Px(24), Px(87), Px(240), Px(4), Px(2)))
        using (var bg = new SolidBrush(Color.FromArgb(226, 236, 232))) g.FillPath(bg, track);
        // Only the installer reports a percentage. Normal startup gets a quiet moving accent.
        float left = 24, width = 240 * value / 100f;
        if (opening)
        {
            width = 68;
            var phase = SystemInformation.IsMenuAnimationEnabled ? Math.Cos(animation.Elapsed.TotalSeconds * 4.2) : 0;
            left += (float)(86 * (1 - phase));
        }
        if (width > 0)
        using (var bar = Rounded(Px(left), Px(87), Math.Max(Px(4), Px(width)), Px(4), Px(2)))
        using (var fill = new SolidBrush(jade)) g.FillPath(fill, bar);
    }

    public void Repair()
    {
        Invoke((Action)(() => {
            opening = false;
            Text = AccessibleName = "正在修复灵感";
            cancel.Visible = true;
            Refresh();
        }));
    }

    public void Report(string message, long bytes, long total)
    {
        // Preparation accounts for 80% of the bar; verification reads the files back.
        if (!cancelled) stage = message;
        percent = (int)(bytes <= total ? bytes * 80 / total : 80 + (bytes - total) * 19 / total);
    }

    public void CheckCancel()
    {
        if (cancelled) throw new OperationCanceledException();
    }

    public void BeginSwitch()
    {
        Invoke((Action)(() => {
            switching = true;
            cancel.Visible = false;
            stage = "正在启动灵感";
            percent = 100;
            Refresh();
        }));
        CheckCancel();
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        if (!finished)
        {
            e.Cancel = true;
            if (!switching && !opening)
            {
                cancelled = true;
                cancel.Enabled = false;
                stage = "正在取消";
            }
        }
        base.OnFormClosing(e);
    }

    public void Run(Action work)
    {
        Shown += async (sender, e) => {
            refresh.Start();
            try { await Task.Run(work); }
            catch (Exception err) { failure = err; }
            finally { finished = true; Close(); }
        };
        Application.Run(this);
        if (failure != null) throw failure;
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing) { refresh.Dispose(); mark.Dispose(); }
        base.Dispose(disposing);
    }
}
