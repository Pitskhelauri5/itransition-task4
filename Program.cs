using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text;

var builder = WebApplication.CreateBuilder(args);
var app = builder.Build();

app.UseDefaultFiles();
app.UseStaticFiles();

string[] baseMoves =
{
    "Rock", "Paper", "Scissors", "Lizard", "Spock",
    "Fire", "Water", "Lightning", "Shield", "Blade",
    "Meteor", "Frost", "Gravity", "Echo", "Nova",
    "Titan", "Pulse", "Phantom", "Quake", "Vortex"
};

string[] prefixes =
{
    "Solar", "Lunar", "Cosmic", "Shadow", "Crystal",
    "Iron", "Thunder", "Storm", "Void", "Ember",
    "Astral", "Prism", "Obsidian", "Radiant", "Frost"
};

string[] GenerateMoves(int count)
{
    var list = new List<string>(count);
    for (int i = 0; i < count; i++)
    {
        if (i < baseMoves.Length)
        {
            list.Add(baseMoves[i]);
        }
        else
        {
            int p = ((i - baseMoves.Length) / baseMoves.Length) % prefixes.Length;
            int b = (i - baseMoves.Length) % baseMoves.Length;
            list.Add($"{prefixes[p]} {baseMoves[b]}");
        }
    }
    return list.ToArray();
}

string ComputeHmac(string keyHex, string message)
{
    byte[] keyBytes = Convert.FromHexString(keyHex);
    byte[] messageBytes = Encoding.UTF8.GetBytes(message);
    using var hmac = new HMACSHA256(keyBytes);
    return Convert.ToHexString(hmac.ComputeHash(messageBytes)).ToLowerInvariant();
}

string GetResult(int playerIndex, int computerIndex, int total)
{
    if (playerIndex == computerIndex) return "Draw";
    int half = total / 2;
    int diff = (playerIndex - computerIndex + total) % total;
    return diff <= half ? "Win" : "Lose";
}

var currentMoves = GenerateMoves(5);
var rounds = new ConcurrentDictionary<string, RoundState>();

app.MapGet("/api/moves", () => Results.Ok(new { moves = currentMoves }));

app.MapPost("/api/moves", (MovesRequest req) =>
{
    if (req.Moves is not null && req.Moves.Length >= 3 && req.Moves.Length % 2 == 1)
    {
        currentMoves = req.Moves
            .Select(m => m.Trim())
            .Where(m => !string.IsNullOrWhiteSpace(m))
            .Distinct()
            .ToArray();

        if (currentMoves.Length < 3 || currentMoves.Length % 2 == 0)
        {
            return Results.BadRequest(new { error = "Provide an odd number of unique moves (>= 3)." });
        }

        return Results.Ok(new { moves = currentMoves });
    }

    if (req.Count.HasValue && req.Count.Value >= 3 && req.Count.Value % 2 == 1)
    {
        currentMoves = GenerateMoves(req.Count.Value);
        return Results.Ok(new { moves = currentMoves });
    }

    return Results.BadRequest(new { error = "Provide an odd count >= 3 or odd list of moves." });
});

app.MapPost("/api/round/prepare", () =>
{
    int computerIndex = RandomNumberGenerator.GetInt32(currentMoves.Length);
    string computerMove = currentMoves[computerIndex];
    byte[] keyBytes = RandomNumberGenerator.GetBytes(32);
    string keyHex = Convert.ToHexString(keyBytes).ToLowerInvariant();
    string hmacHex = ComputeHmac(keyHex, computerMove);
    string roundId = Guid.NewGuid().ToString("N");

    rounds[roundId] = new RoundState(computerIndex, computerMove, keyHex, hmacHex, currentMoves.ToArray());

    return Results.Ok(new
    {
        roundId,
        hmac = hmacHex,
        moves = currentMoves
    });
});

app.MapPost("/api/round/play", (PlayRequest req) =>
{
    if (!rounds.TryRemove(req.RoundId, out var round))
    {
        return Results.BadRequest(new { error = "Invalid or already completed round." });
    }

    int playerIndex = Array.IndexOf(round.Moves, req.PlayerMove);
    if (playerIndex == -1)
    {
        return Results.BadRequest(new { error = "Invalid move." });
    }

    string outcome = GetResult(playerIndex, round.ComputerIndex, round.Moves.Length);
    string verifyHmac = ComputeHmac(round.KeyHex, round.ComputerMove);

    return Results.Ok(new
    {
        outcome,
        playerMove = req.PlayerMove,
        computerMove = round.ComputerMove,
        key = round.KeyHex,
        hmac = round.HmacHex,
        verified = string.Equals(verifyHmac, round.HmacHex, StringComparison.OrdinalIgnoreCase)
    });
});

app.MapPost("/api/round/verify", (VerifyRequest req) =>
{
    try
    {
        string computed = ComputeHmac(req.Key.Trim(), req.ComputerMove);
        bool matches = string.Equals(computed, req.Hmac.Trim(), StringComparison.OrdinalIgnoreCase);
        return Results.Ok(new { matches, computedHmac = computed });
    }
    catch
    {
        return Results.BadRequest(new { error = "Invalid hex key format." });
    }
});

app.Run();

record RoundState(int ComputerIndex, string ComputerMove, string KeyHex, string HmacHex, string[] Moves);
record MovesRequest(int? Count, string[]? Moves);
record PlayRequest(string RoundId, string PlayerMove);
record VerifyRequest(string Key, string ComputerMove, string Hmac);
