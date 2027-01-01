using System.Diagnostics;
using Microsoft.AspNetCore.Builder;
using OpenTelemetry.Trace;

namespace ExpenseInsights.Api.Tests;

public class TelemetryTests
{
    [Theory]
    [InlineData(ActivityKind.Server, SamplingDecision.RecordAndSample)]
    [InlineData(ActivityKind.Internal, SamplingDecision.RecordAndSample)]
    [InlineData(ActivityKind.Client, SamplingDecision.Drop)] // a migration, or the health check's query
    public void OnlyRequestsAndOwnWork_StartATrace(ActivityKind kind, SamplingDecision expected)
    {
        var result = new Telemetry.OwnWorkSampler().ShouldSample(new SamplingParameters(default, ActivityTraceId.CreateRandom(), "x", kind));

        Assert.Equal(expected, result.Decision);
    }

    [Theory]
    [InlineData("", false)]
    [InlineData("http://collector:4318", true)]
    public void NothingIsSent_WithoutACollector(string endpoint, bool expected)
    {
        var builder = WebApplication.CreateBuilder();
        builder.Configuration["OTEL_EXPORTER_OTLP_ENDPOINT"] = endpoint;

        builder.AddTelemetry();

        Assert.Equal(expected, builder.Services.Any(s => s.ServiceType == typeof(TracerProvider)));
    }
}
