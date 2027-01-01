using System.Net;
using System.Net.Http;
using System.Net.Sockets;
using System.Net.WebSockets;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

partial class Native
{
    record ObsConnection(int port, string password);

    [DllImport("iphlpapi.dll")]
    static extern uint GetExtendedTcpTable(byte[] table, ref int size, bool sort, int family, int tableClass, int reserved);

    // Match the server half of this exact loopback connection before authenticating.
    static bool OwnedByObs(int port, int clientPort, int pid)
    {
        int size = 0;
        for (int attempt = 0; attempt < 3; attempt++)
        {
            var rows = new byte[size];
            var status = GetExtendedTcpTable(rows, ref size, false, 2, 5, 0); // AF_INET, TCP_TABLE_OWNER_PID_ALL
            if (status == 122) continue; // buffer too small
            if (status != 0) return false;
            int count = BitConverter.ToInt32(rows, 0);
            for (int i = 0; i < count; i++)
            {
                // MIB_TCPROW_OWNER_PID stores the two ports in network byte order.
                int offset = 4 + i * 24;
                if (BitConverter.ToInt32(rows, offset) == 5 &&
                    BitConverter.ToInt32(rows, offset + 4) == 0x0100007f &&
                    rows[offset + 8] * 256 + rows[offset + 9] == port &&
                    BitConverter.ToInt32(rows, offset + 12) == 0x0100007f &&
                    rows[offset + 16] * 256 + rows[offset + 17] == clientPort &&
                    BitConverter.ToInt32(rows, offset + 20) == pid) return true;
            }
            return false;
        }
        return false;
    }

    static async Task ObsCommand(ObsConnection obs, WindowInfo target, Shortcut shortcut = null)
    {
        if (obs == null || obs.port is < 1 or > 65535 || string.IsNullOrEmpty(obs.password))
            throw new Exception("Set up OBS WebSocket in LumaFlow Settings for background actions.");
        using var timeout = new CancellationTokenSource(5000);
        var token = timeout.Token;
        using var http = new HttpMessageInvoker(new SocketsHttpHandler
        {
            UseProxy = false, AllowAutoRedirect = false,
            ConnectCallback = async (_, ct) =>
            {
                var socket = new Socket(AddressFamily.InterNetwork, SocketType.Stream, ProtocolType.Tcp);
                try
                {
                    await socket.ConnectAsync(IPAddress.Loopback, obs.port, ct);
                    int local = ((IPEndPoint)socket.LocalEndPoint).Port;
                    if (!OwnedByObs(obs.port, local, target.pid))
                        throw new Exception("OBS instance mismatch");
                    return new NetworkStream(socket, ownsSocket: true);
                }
                catch { socket.Dispose(); throw; }
            }
        });
        using var ws = new ClientWebSocket();
        ws.Options.AddSubProtocol("obswebsocket.json");
        async Task Send(object message) =>
            await ws.SendAsync(JsonSerializer.SerializeToUtf8Bytes(message), WebSocketMessageType.Text, true, token);
        async Task<JsonElement> Receive(int op)
        {
            var buffer = new byte[16384];
            int length = 0;
            while (true)
            {
                var part = await ws.ReceiveAsync(buffer.AsMemory(length), token);
                if (part.MessageType != WebSocketMessageType.Text) throw new Exception();
                length += part.Count;
                if (part.EndOfMessage) break;
                if (length == buffer.Length) throw new Exception();
            }
            var msg = JsonSerializer.Deserialize<JsonElement>(buffer.AsSpan(0, length));
            if (msg.GetProperty("op").GetInt32() != op) throw new Exception();
            return msg.GetProperty("d");
        }
        static string Hash(string input) => Convert.ToBase64String(SHA256.HashData(Encoding.UTF8.GetBytes(input)));
        try
        {
            await ws.ConnectAsync(new Uri($"ws://127.0.0.1:{obs.port}/"), http, token);
            var auth = (await Receive(0)).GetProperty("authentication");
            var secret = Hash(obs.password + auth.GetProperty("salt").GetString());
            var authentication = Hash(secret + auth.GetProperty("challenge").GetString());
            await Send(new { op = 1, d = new { rpcVersion = 1, eventSubscriptions = 0, authentication } });
            await Receive(2);
        }
        catch
        {
            throw new Exception("Cannot connect to the selected OBS instance. Check WebSocket server, port, authentication and password in Settings.");
        }
        Verify(target);
        string requestType = shortcut == null ? "TriggerStudioModeTransition" : "TriggerHotkeyByKeySequence";
        object requestData = shortcut == null ? new {} : new {
            keyId = "OBS_KEY_" + shortcut.ObsKey,
            keyModifiers = new { control = shortcut.Ctrl, shift = shortcut.Shift, alt = shortcut.Alt }
        };
        var requestId = Guid.NewGuid().ToString();
        bool success;
        try
        {
            await Send(new { op = 6, d = new { requestType, requestId, requestData } });
            var response = await Receive(7);
            if (response.GetProperty("requestId").GetString() != requestId ||
                response.GetProperty("requestType").GetString() != requestType) throw new Exception();
            success = response.GetProperty("requestStatus").GetProperty("result").GetBoolean();
        }
        catch { throw new Exception(shortcut == null ? "OBS transition sent but unconfirmed. Check Program before running again." : "OBS shortcut sent but unconfirmed. Check OBS before running again."); }
        if (!success && shortcut != null) throw new Exception("OBS rejected this shortcut. Check your OBS hotkey assignments.");
        if (!success) throw new Exception("OBS rejected the transition. Check Studio Mode and the preview scene.");
    }
}
