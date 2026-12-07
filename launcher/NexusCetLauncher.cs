using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace NexusCetLauncher
{
    internal static class Program
    {
        private const int DefaultPort = 8765;
        private const string IndexRedirectPath = "/04_%E6%9C%AC%E5%9C%B0%E7%A6%BB%E7%BA%BF%E5%88%B7%E9%A2%98%E5%99%A8/index.html";

        [STAThread]
        private static void Main(string[] args)
        {
            bool noOpen = false;
            int? requestedPort = null;

            for (int i = 0; i < args.Length; i++)
            {
                string arg = args[i];
                if (string.Equals(arg, "--no-open", StringComparison.OrdinalIgnoreCase))
                {
                    noOpen = true;
                }
                else if (string.Equals(arg, "--port", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                {
                    int p;
                    if (int.TryParse(args[i + 1], out p) && p > 0 && p <= 65535)
                    {
                        requestedPort = p;
                    }
                    i++;
                }
                else if (arg.StartsWith("--port=", StringComparison.OrdinalIgnoreCase))
                {
                    int p;
                    if (int.TryParse(arg.Substring(7), out p) && p > 0 && p <= 65535)
                    {
                        requestedPort = p;
                    }
                }
            }

            // Single-instance check: when started without --port / --no-open,
            // if 127.0.0.1:8765 is already listening, open browser and exit cleanly.
            if (!requestedPort.HasValue && !noOpen && IsPortListening(IPAddress.Loopback, DefaultPort))
            {
                OpenBrowser("http://127.0.0.1:" + DefaultPort + "/");
                return;
            }

            string baseDir = Path.GetFullPath(AppDomain.CurrentDomain.BaseDirectory);

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            using (var app = new TrayApp(baseDir, requestedPort ?? DefaultPort, requestedPort.HasValue, !noOpen))
            {
                if (!app.Start())
                {
                    return;
                }
                Application.Run();
            }
        }

        private static bool IsPortListening(IPAddress ip, int port)
        {
            try
            {
                using (var client = new TcpClient())
                {
                    IAsyncResult ar = client.BeginConnect(ip, port, null, null);
                    bool success = ar.AsyncWaitHandle.WaitOne(250, false);
                    if (!success)
                    {
                        return false;
                    }
                    client.EndConnect(ar);
                    return true;
                }
            }
            catch
            {
                return false;
            }
        }

        internal static void OpenBrowser(string url)
        {
            try
            {
                Process.Start(new ProcessStartInfo
                {
                    FileName = url,
                    UseShellExecute = true
                });
            }
            catch
            {
                // Ignore browser launch errors
            }
        }
    }

    internal sealed class TrayApp : IDisposable
    {
        private readonly string _baseDir;
        private readonly int _preferredPort;
        private readonly bool _strictPort;
        private readonly bool _openOnStart;

        private HttpStaticServer _server;
        private NotifyIcon _trayIcon;
        private ContextMenu _menu;
        private Icon _appIcon;
        private bool _disposed;

        public TrayApp(string baseDir, int preferredPort, bool strictPort, bool openOnStart)
        {
            _baseDir = baseDir;
            _preferredPort = preferredPort;
            _strictPort = strictPort;
            _openOnStart = openOnStart;
        }

        public bool Start()
        {
            _server = new HttpStaticServer(_baseDir);
            int boundPort;
            if (!_server.Start(_preferredPort, _strictPort, out boundPort))
            {
                MessageBox.Show(
                    "无法启动本地服务端口 " + _preferredPort + "，请检查端口占用或使用 --port 指定其他端口。",
                    "NEXUS CET 刷题台",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error
                );
                return false;
            }

            string baseUrl = "http://127.0.0.1:" + boundPort + "/";

            try
            {
                _appIcon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            }
            catch
            {
                _appIcon = null;
            }

            _menu = new ContextMenu();
            _menu.MenuItems.Add("打开 NEXUS CET 刷题台", (s, e) => Program.OpenBrowser(baseUrl));
            _menu.MenuItems.Add("复制本地网址", (s, e) => CopyUrlToClipboard(baseUrl));
            _menu.MenuItems.Add("创建桌面快捷方式", (s, e) => CreateDesktopShortcut());
            _menu.MenuItems.Add("-");
            _menu.MenuItems.Add("退出后台服务", (s, e) => ExitApp());

            _trayIcon = new NotifyIcon
            {
                Icon = _appIcon ?? SystemIcons.Application,
                Text = "NEXUS CET 刷题台 (" + boundPort + ")",
                ContextMenu = _menu,
                Visible = true
            };
            _trayIcon.DoubleClick += (s, e) => Program.OpenBrowser(baseUrl);

            if (_openOnStart)
            {
                Program.OpenBrowser(baseUrl);
            }

            return true;
        }

        private static void CopyUrlToClipboard(string url)
        {
            try
            {
                Clipboard.SetText(url);
            }
            catch
            {
                // Ignore clipboard errors
            }
        }

        private void CreateDesktopShortcut()
        {
            try
            {
                string desktopDir = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
                string lnkPath = Path.Combine(desktopDir, "NEXUS CET 四六级刷题台.lnk");

                Type shellType = Type.GetTypeFromProgID("WScript.Shell");
                if (shellType == null)
                {
                    MessageBox.Show("系统不支持 WScript.Shell，无法创建快捷方式。", "NEXUS CET 刷题台", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                    return;
                }

                object shell = Activator.CreateInstance(shellType);
                object shortcut = shellType.InvokeMember(
                    "CreateShortcut",
                    BindingFlags.InvokeMethod,
                    null,
                    shell,
                    new object[] { lnkPath }
                );

                Type shortcutType = shortcut.GetType();
                shortcutType.InvokeMember("TargetPath", BindingFlags.SetProperty, null, shortcut, new object[] { Application.ExecutablePath });
                shortcutType.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, shortcut, new object[] { Path.GetDirectoryName(Application.ExecutablePath) });
                shortcutType.InvokeMember("Description", BindingFlags.SetProperty, null, shortcut, new object[] { "NEXUS CET 四六级本地离线刷题台" });
                shortcutType.InvokeMember("IconLocation", BindingFlags.SetProperty, null, shortcut, new object[] { Application.ExecutablePath + ",0" });
                shortcutType.InvokeMember("Save", BindingFlags.InvokeMethod, null, shortcut, null);

                if (_trayIcon != null)
                {
                    _trayIcon.ShowBalloonTip(2500, "NEXUS CET 刷题台", "已创建桌面快捷方式：NEXUS CET 四六级刷题台.lnk", ToolTipIcon.Info);
                }
            }
            catch (Exception ex)
            {
                MessageBox.Show("创建桌面快捷方式失败：" + ex.Message, "NEXUS CET 刷题台", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            }
        }

        private void ExitApp()
        {
            Dispose();
            Application.Exit();
        }

        public void Dispose()
        {
            if (_disposed)
            {
                return;
            }
            _disposed = true;

            if (_trayIcon != null)
            {
                _trayIcon.Visible = false;
                _trayIcon.Dispose();
                _trayIcon = null;
            }

            if (_menu != null)
            {
                _menu.Dispose();
                _menu = null;
            }

            if (_appIcon != null)
            {
                _appIcon.Dispose();
                _appIcon = null;
            }

            if (_server != null)
            {
                _server.Stop();
                _server = null;
            }
        }
    }

    internal sealed class HttpStaticServer
    {
        private const string RootRedirectLocation = "/04_%E6%9C%AC%E5%9C%B0%E7%A6%BB%E7%BA%BF%E5%88%B7%E9%A2%98%E5%99%A8/index.html";
        private static readonly Dictionary<string, string> MimeTypes = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            { ".html", "text/html; charset=utf-8" },
            { ".htm", "text/html; charset=utf-8" },
            { ".css", "text/css; charset=utf-8" },
            { ".js", "application/javascript; charset=utf-8" },
            { ".json", "application/json; charset=utf-8" },
            { ".mp3", "audio/mpeg" },
            { ".pdf", "application/pdf" },
            { ".svg", "image/svg+xml" },
            { ".png", "image/png" },
            { ".ico", "image/x-icon" },
            { ".jpg", "image/jpeg" },
            { ".jpeg", "image/jpeg" },
            { ".webp", "image/webp" },
            { ".txt", "text/plain; charset=utf-8" },
            { ".woff", "font/woff" },
            { ".woff2", "font/woff2" },
            { ".wasm", "application/wasm" }
        };

        private readonly string _baseDir;
        private readonly string _baseDirWithSep;
        private TcpListener _listener;
        private volatile bool _running;
        private Thread _acceptThread;

        public HttpStaticServer(string baseDir)
        {
            _baseDir = Path.GetFullPath(baseDir).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
            _baseDirWithSep = _baseDir + Path.DirectorySeparatorChar;
        }

        public bool Start(int preferredPort, bool strictPort, out int boundPort)
        {
            boundPort = 0;

            if (TryBind(preferredPort, out boundPort))
            {
                return StartAcceptLoop();
            }

            if (strictPort)
            {
                return false;
            }

            // Auto-pick a free port if preferred port is unavailable
            for (int p = preferredPort + 1; p <= preferredPort + 50 && p <= 65535; p++)
            {
                if (TryBind(p, out boundPort))
                {
                    return StartAcceptLoop();
                }
            }

            if (TryBind(0, out boundPort))
            {
                return StartAcceptLoop();
            }

            return false;
        }

        private bool TryBind(int port, out int boundPort)
        {
            boundPort = 0;
            TcpListener candidate = null;
            try
            {
                candidate = new TcpListener(IPAddress.Loopback, port);
                candidate.Start(128);
                boundPort = ((IPEndPoint)candidate.LocalEndpoint).Port;
                _listener = candidate;
                return true;
            }
            catch
            {
                if (candidate != null)
                {
                    try { candidate.Stop(); } catch { }
                }
                return false;
            }
        }

        private bool StartAcceptLoop()
        {
            _running = true;
            _acceptThread = new Thread(AcceptLoop)
            {
                IsBackground = true,
                Name = "NexusCetHttpAccept"
            };
            _acceptThread.Start();
            return true;
        }

        public void Stop()
        {
            _running = false;
            if (_listener != null)
            {
                try { _listener.Stop(); } catch { }
            }
        }

        private void AcceptLoop()
        {
            while (_running)
            {
                try
                {
                    TcpClient client = _listener.AcceptTcpClient();
                    ThreadPool.QueueUserWorkItem(HandleClient, client);
                }
                catch
                {
                    if (!_running)
                    {
                        break;
                    }
                }
            }
        }

        private void HandleClient(object state)
        {
            var client = (TcpClient)state;
            try
            {
                client.ReceiveTimeout = 10000;
                client.SendTimeout = 30000;

                using (client)
                using (NetworkStream stream = client.GetStream())
                {
                    var reader = new StreamReader(stream, Encoding.ASCII, false, 4096, true);
                    string requestLine = reader.ReadLine();
                    if (string.IsNullOrEmpty(requestLine))
                    {
                        return;
                    }

                    string[] parts = requestLine.Split(' ');
                    if (parts.Length < 2)
                    {
                        SendStatus(stream, 400, "Bad Request", false);
                        return;
                    }

                    string method = parts[0].ToUpperInvariant();
                    string rawTarget = parts[1];

                    string rangeHeader = null;
                    string headerLine;
                    while ((headerLine = reader.ReadLine()) != null)
                    {
                        if (headerLine.Length == 0)
                        {
                            break;
                        }
                        int colon = headerLine.IndexOf(':');
                        if (colon > 0)
                        {
                            string name = headerLine.Substring(0, colon).Trim();
                            if (string.Equals(name, "Range", StringComparison.OrdinalIgnoreCase))
                            {
                                rangeHeader = headerLine.Substring(colon + 1).Trim();
                            }
                        }
                    }

                    if (method != "GET" && method != "HEAD")
                    {
                        SendStatus(stream, 405, "Method Not Allowed", false);
                        return;
                    }

                    bool isHead = (method == "HEAD");

                    // Strip query string and fragment
                    int qIdx = rawTarget.IndexOf('?');
                    if (qIdx >= 0)
                    {
                        rawTarget = rawTarget.Substring(0, qIdx);
                    }
                    int fIdx = rawTarget.IndexOf('#');
                    if (fIdx >= 0)
                    {
                        rawTarget = rawTarget.Substring(0, fIdx);
                    }

                    if (rawTarget == "/")
                    {
                        SendRedirect(stream, RootRedirectLocation, isHead);
                        return;
                    }

                    string decodedPath;
                    try
                    {
                        decodedPath = Uri.UnescapeDataString(rawTarget);
                    }
                    catch
                    {
                        SendStatus(stream, 400, "Bad Request", isHead);
                        return;
                    }

                    // Normalize slashes and block path traversal
                    string relPath = decodedPath.Replace('/', Path.DirectorySeparatorChar).TrimStart(Path.DirectorySeparatorChar);
                    if (relPath.IndexOf('\0') >= 0)
                    {
                        SendStatus(stream, 403, "Forbidden", isHead);
                        return;
                    }

                    string candidatePath;
                    try
                    {
                        candidatePath = Path.GetFullPath(Path.Combine(_baseDir, relPath));
                    }
                    catch
                    {
                        SendStatus(stream, 403, "Forbidden", isHead);
                        return;
                    }

                    // Strict canonical path traversal guard
                    bool insideBase = string.Equals(candidatePath, _baseDir, StringComparison.OrdinalIgnoreCase)
                                      || candidatePath.StartsWith(_baseDirWithSep, StringComparison.OrdinalIgnoreCase);
                    if (!insideBase)
                    {
                        SendStatus(stream, 403, "Forbidden", isHead);
                        return;
                    }

                    if (Directory.Exists(candidatePath))
                    {
                        string dirIndex = Path.Combine(candidatePath, "index.html");
                        if (File.Exists(dirIndex))
                        {
                            candidatePath = dirIndex;
                        }
                        else
                        {
                            SendStatus(stream, 404, "Not Found", isHead);
                            return;
                        }
                    }

                    if (!File.Exists(candidatePath))
                    {
                        SendStatus(stream, 404, "Not Found", isHead);
                        return;
                    }

                    ServeFile(stream, candidatePath, rangeHeader, isHead);
                }
            }
            catch
            {
                // Catch all socket / IO / client disconnect errors silently
            }
        }

        private static void SendRedirect(NetworkStream stream, string location, bool isHead)
        {
            byte[] body = Encoding.UTF8.GetBytes("Redirecting to " + location);
            var sb = new StringBuilder();
            sb.Append("HTTP/1.1 302 Found\r\n");
            sb.Append("Location: ").Append(location).Append("\r\n");
            sb.Append("Content-Type: text/plain; charset=utf-8\r\n");
            sb.Append("Content-Length: ").Append(body.Length).Append("\r\n");
            sb.Append("Connection: close\r\n\r\n");

            byte[] headerBytes = Encoding.ASCII.GetBytes(sb.ToString());
            stream.Write(headerBytes, 0, headerBytes.Length);
            if (!isHead)
            {
                stream.Write(body, 0, body.Length);
            }
        }

        private static void SendStatus(NetworkStream stream, int code, string reason, bool isHead)
        {
            byte[] body = Encoding.UTF8.GetBytes(code + " " + reason);
            var sb = new StringBuilder();
            sb.Append("HTTP/1.1 ").Append(code).Append(' ').Append(reason).Append("\r\n");
            sb.Append("Content-Type: text/plain; charset=utf-8\r\n");
            sb.Append("Content-Length: ").Append(body.Length).Append("\r\n");
            sb.Append("Connection: close\r\n\r\n");

            byte[] headerBytes = Encoding.ASCII.GetBytes(sb.ToString());
            stream.Write(headerBytes, 0, headerBytes.Length);
            if (!isHead)
            {
                stream.Write(body, 0, body.Length);
            }
        }

        private static void ServeFile(NetworkStream stream, string filePath, string rangeHeader, bool isHead)
        {
            var info = new FileInfo(filePath);
            long totalLength = info.Length;
            string ext = Path.GetExtension(filePath);
            string contentType;
            if (!MimeTypes.TryGetValue(ext ?? "", out contentType))
            {
                contentType = "application/octet-stream";
            }

            long start = 0;
            long end = totalLength - 1;
            bool isPartial = false;

            if (!string.IsNullOrEmpty(rangeHeader) && totalLength > 0)
            {
                if (!TryParseRange(rangeHeader, totalLength, out start, out end))
                {
                    var errSb = new StringBuilder();
                    errSb.Append("HTTP/1.1 416 Range Not Satisfiable\r\n");
                    errSb.Append("Content-Range: bytes */").Append(totalLength).Append("\r\n");
                    errSb.Append("Content-Length: 0\r\n");
                    errSb.Append("Connection: close\r\n\r\n");
                    byte[] errBytes = Encoding.ASCII.GetBytes(errSb.ToString());
                    stream.Write(errBytes, 0, errBytes.Length);
                    return;
                }
                isPartial = true;
            }

            long contentLength = totalLength == 0 ? 0 : (end - start + 1);

            var sb = new StringBuilder();
            if (isPartial)
            {
                sb.Append("HTTP/1.1 206 Partial Content\r\n");
                sb.Append("Content-Range: bytes ").Append(start).Append('-').Append(end).Append('/').Append(totalLength).Append("\r\n");
            }
            else
            {
                sb.Append("HTTP/1.1 200 OK\r\n");
            }

            sb.Append("Content-Type: ").Append(contentType).Append("\r\n");
            sb.Append("Accept-Ranges: bytes\r\n");
            sb.Append("Content-Length: ").Append(contentLength).Append("\r\n");
            sb.Append("Cache-Control: no-cache\r\n");
            sb.Append("Connection: close\r\n\r\n");

            byte[] headerBytes = Encoding.ASCII.GetBytes(sb.ToString());
            stream.Write(headerBytes, 0, headerBytes.Length);

            if (isHead || contentLength == 0)
            {
                return;
            }

            using (var fs = new FileStream(filePath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
            {
                if (start > 0)
                {
                    fs.Seek(start, SeekOrigin.Begin);
                }

                byte[] buffer = new byte[65536];
                long remaining = contentLength;
                while (remaining > 0)
                {
                    int toRead = (int)Math.Min(buffer.Length, remaining);
                    int read = fs.Read(buffer, 0, toRead);
                    if (read <= 0)
                    {
                        break;
                    }
                    stream.Write(buffer, 0, read);
                    remaining -= read;
                }
            }
        }

        private static bool TryParseRange(string rangeHeader, long totalLength, out long start, out long end)
        {
            start = 0;
            end = totalLength - 1;

            if (!rangeHeader.StartsWith("bytes=", StringComparison.OrdinalIgnoreCase))
            {
                return false;
            }

            string spec = rangeHeader.Substring(6).Trim();
            int comma = spec.IndexOf(',');
            if (comma >= 0)
            {
                spec = spec.Substring(0, comma).Trim();
            }

            int dash = spec.IndexOf('-');
            if (dash < 0)
            {
                return false;
            }

            string startStr = spec.Substring(0, dash).Trim();
            string endStr = spec.Substring(dash + 1).Trim();

            if (startStr.Length == 0 && endStr.Length == 0)
            {
                return false;
            }

            if (startStr.Length == 0)
            {
                long suffixLen;
                if (!long.TryParse(endStr, out suffixLen) || suffixLen <= 0)
                {
                    return false;
                }
                start = Math.Max(0, totalLength - suffixLen);
                end = totalLength - 1;
                return true;
            }

            if (!long.TryParse(startStr, out start) || start < 0 || start >= totalLength)
            {
                return false;
            }

            if (endStr.Length == 0)
            {
                end = totalLength - 1;
                return true;
            }

            if (!long.TryParse(endStr, out end) || end < start)
            {
                return false;
            }

            if (end >= totalLength)
            {
                end = totalLength - 1;
            }

            return true;
        }
    }
}
