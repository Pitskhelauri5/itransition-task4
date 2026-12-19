using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

var builder = WebApplication.CreateBuilder(args);

var port = Environment.GetEnvironmentVariable("PORT") ?? "8080";
builder.WebHost.UseUrls($"http://0.0.0.0:{port}");

var app = builder.Build();

app.UseDefaultFiles();
app.UseStaticFiles();

var pendingRounds = new Dictionary<string, PendingRound>();
var lockObj = new object();

app.MapPost("/api/round/prepare", (PrepareRoundRequest req) =>
{
    var moves = NormalizeMoves(req.Moves);
    if (moves.Count < 3 || moves.Count % 2 == 0)
    {
        return Results.BadRequest(new { error = "Moves count must be an odd number >= 3." });
    }

    int computerIndex = RandomNumberGenerator.GetInt32(moves.Count);
    string computerMove = moves[computerIndex];
    string roundId = Guid.NewGuid().ToString("N");

    byte[] secretBytes = RandomNumberGenerator.GetBytes(32);
    string secretHex = Convert.ToHexString(secretBytes);

    string payload = $"{roundId}:{computerMove}:{secretHex}";
    string hmacHex = ComputeHmacSha256(payload, secretHex);

    var round = new PendingRound(roundId, moves, computerIndex, computerMove, secretHex, hmacHex);
    lock (lockObj)
    {
        pendingRounds[roundId] = round;
    }

    return Results.Ok(new
    {
        roundId,
        hmac = hmacHex,
        payloadFormat = "roundId:computerMove:secret"
    });
});

app.MapPost("/api/round/play", (PlayRoundRequest req) =>
{
    PendingRound? round;
    lock (lockObj)
    {
        if (!pendingRounds.TryGetValue(req.RoundId, out round))
        {
            return Results.NotFound(new { error = "Round not found or already finished." });
        }
        pendingRounds.Remove(req.RoundId);
    }

    var moves = round.Moves;
    int userIndex = moves.FindIndex(m => string.Equals(m, req.UserMove, StringComparison.Ordinal));
    if (userIndex < 0)
    {
        return Results.BadRequest(new { error = "Invalid move selected." });
    }

    string outcome = GetOutcome(userIndex, round.ComputerIndex, moves.Count);
    string payload = $"{round.RoundId}:{round.ComputerMove}:{round.SecretHex}";

    return Results.Ok(new
    {
        roundId = round.RoundId,
        userMove = moves[userIndex],
        computerMove = round.ComputerMove,
        outcome,
        secret = round.SecretHex,
        hmac = round.HmacHex,
        payload
    });
});

app.MapPost("/api/round/verify", (VerifyHmacRequest req) =>
{
    var payload = req.Payload ?? "";
    var secret = req.Secret ?? "";
    var hmac = req.Hmac ?? "";

    var key = Encoding.UTF8.GetBytes(secret);
    using var h = new HMACSHA256(key);
    var computed = Convert.ToHexString(h.ComputeHash(Encoding.UTF8.GetBytes(payload)));

    var isValid = CryptographicOperations.FixedTimeEquals(
        Encoding.UTF8.GetBytes(computed.ToLowerInvariant()),
        Encoding.UTF8.GetBytes(hmac.Trim().ToLowerInvariant()));

    return Results.Ok(new { valid = isValid, computedHmac = computed });
});
app.Run();

static List<string> NormalizeMoves(List<string>? moves)
{
    if (moves is null) return [];
    return moves
        .Select(m => m?.Trim() ?? string.Empty)
        .Where(m => !string.IsNullOrWhiteSpace(m))
        .ToList();
}

static string GetOutcome(int userIdx, int compIdx, int n)
{
    if (userIdx == compIdx) return "draw";

    int half = n / 2;
    int diff = (compIdx - userIdx + n) % n;
    return diff <= half ? "win" : "lose";
}

static string ComputeHmacSha256(string message, string key)
{
    byte[] keyBytes = Encoding.UTF8.GetBytes(key);
    byte[] msgBytes = Encoding.UTF8.GetBytes(message);
    byte[] hash = HMACSHA256.HashData(keyBytes, msgBytes);
    return Convert.ToHexString(hash);
}

record PrepareRoundRequest(List<string>? Moves);
record PlayRoundRequest(string RoundId, string UserMove);
record VerifyHmacRequest(string Payload, string Secret, string Hmac);
record PendingRound(
    string RoundId,
    List<string> Moves,
    int ComputerIndex,
    string ComputerMove,
    string SecretHex,
    string HmacHex
);

