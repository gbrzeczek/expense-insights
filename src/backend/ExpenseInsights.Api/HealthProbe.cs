namespace ExpenseInsights.Api;

/// <summary>
/// `dotnet ExpenseInsights.Api.dll healthcheck`: the container healthcheck. The production image is
/// chiseled (no shell, no curl), so the app requests its own /health.
/// </summary>
public static class HealthProbe
{
    public const string Command = "healthcheck";

    public static async Task<int> RunAsync()
    {
        var port = Environment.GetEnvironmentVariable("ASPNETCORE_HTTP_PORTS")?.Split(';')[0];
        var url = $"http://127.0.0.1:{(string.IsNullOrEmpty(port) ? "8080" : port)}/health";
        using var client = new HttpClient { Timeout = TimeSpan.FromSeconds(5) };
        try
        {
            using var response = await client.GetAsync(url);
            Console.WriteLine($"{url}: {(int)response.StatusCode}");
            return response.IsSuccessStatusCode ? 0 : 1;
        }
        catch (Exception exception) when (exception is HttpRequestException or TaskCanceledException)
        {
            Console.WriteLine($"{url}: {exception.Message}");
            return 1;
        }
    }
}
