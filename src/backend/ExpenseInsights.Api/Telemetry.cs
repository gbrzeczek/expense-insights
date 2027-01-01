using System.Diagnostics;
using Npgsql;
using OpenTelemetry;
using OpenTelemetry.Metrics;
using OpenTelemetry.Resources;
using OpenTelemetry.Trace;

namespace ExpenseInsights.Api;

/// <summary>
/// Logs, traces and metrics for an OpenTelemetry Collector. Off unless
/// <c>OTEL_EXPORTER_OTLP_ENDPOINT</c> is set; the exporter reads that and the other standard
/// <c>OTEL_*</c> variables. Queries are recorded without their values, and nothing about a
/// transaction or an account belongs in a span or a log message.
/// </summary>
internal static class Telemetry
{
    private const string ServiceName = "expense-insights";

    public static ActivitySource Source { get; } = new(ServiceName);

    public static void AddTelemetry(this WebApplicationBuilder builder)
    {
        if (string.IsNullOrWhiteSpace(builder.Configuration["OTEL_EXPORTER_OTLP_ENDPOINT"]))
        {
            return;
        }

        builder.Logging.AddOpenTelemetry(logging => logging.IncludeFormattedMessage = true);
        builder.Services.AddOpenTelemetry()
            // OTEL_SERVICE_NAME and OTEL_RESOURCE_ATTRIBUTES win over the name here.
            .ConfigureResource(resource => resource.AddService(ServiceName).AddEnvironmentVariableDetector())
            .WithTracing(tracing => tracing
                .SetSampler(new ParentBasedSampler(new OwnWorkSampler()))
                .AddSource(ServiceName)
                // The app's files and the health check say nothing new.
                .AddAspNetCoreInstrumentation(options => options.Filter = context => context.Request.Path.StartsWithSegments("/api", StringComparison.Ordinal))
                .AddHttpClientInstrumentation()
                .AddNpgsql())
            .WithMetrics(metrics => metrics.AddAspNetCoreInstrumentation())
            .UseOtlpExporter();
    }

    /// <summary>
    /// Starts a trace for a request or our own background work, but not for a query or call of its
    /// own: migrations, the health check, and the framework loading its keys.
    /// </summary>
    internal sealed class OwnWorkSampler : Sampler
    {
        public override SamplingResult ShouldSample(in SamplingParameters samplingParameters) =>
            new(samplingParameters.Kind is ActivityKind.Client ? SamplingDecision.Drop : SamplingDecision.RecordAndSample);
    }
}
