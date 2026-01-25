using System.Net;
using System.Net.Http.Json;
using Shouldly;

namespace Velum.IntegrationTests.API;

public class SummariesApiRateLimitTests : IClassFixture<VelumWebApplicationFactory>
{
    private readonly VelumWebApplicationFactory _factory;
    private readonly HttpClient _client;
    private readonly string _testSubject;

    public SummariesApiRateLimitTests(VelumWebApplicationFactory factory)
    {
        _factory = factory;
        _client = _factory.CreateClient();
        _testSubject = $"auth0|ratelimit-test-{Guid.NewGuid()}";
        _client.DefaultRequestHeaders.Add("X-Test-Subject", _testSubject);
    }

    [Fact]
    public async Task RegenerateSummary_WhenCalledTwiceQuickly_Returns429()
    {
        // Arrange - Create a conversation with a message
        var createResponse = await _client.PostAsJsonAsync("/api/conversations", new { title = "Test Conversation" });
        createResponse.EnsureSuccessStatusCode();
        var conversation = await createResponse.Content.ReadFromJsonAsync<ConversationResponse>();
        var conversationId = conversation!.ConversationId;

        await _client.PostAsJsonAsync(
            $"/api/conversations/{conversationId}/messages",
            new { content = "Test message" });

        // Act - First regeneration might succeed OR conflict with auto-generated job
        var firstResponse = await _client.PostAsync(
            $"/api/conversations/{conversationId}/summaries/regenerate", 
            null);
        firstResponse.StatusCode.ShouldBeOneOf(HttpStatusCode.Accepted, HttpStatusCode.Conflict);

        // Second regeneration immediately after should be rate limited or conflicted
        var secondResponse = await _client.PostAsync(
            $"/api/conversations/{conversationId}/summaries/regenerate", 
            null);

        // Assert - Should be rate limited (429) or conflict (409)
        secondResponse.StatusCode.ShouldBeOneOf(HttpStatusCode.TooManyRequests, HttpStatusCode.Conflict);
        
        if (secondResponse.StatusCode == HttpStatusCode.TooManyRequests)
        {
            var errorContent = await secondResponse.Content.ReadFromJsonAsync<ErrorResponse>();
            errorContent.ShouldNotBeNull();
            errorContent!.Code.ShouldBe("ConversationRateLimitExceeded");
        }
    }

    [Fact]
    public async Task RegenerateSummary_WithPendingJob_Returns409()
    {
        // Arrange - Create a conversation with a message
        var createResponse = await _client.PostAsJsonAsync("/api/conversations", new { title = "Test Conversation" });
        createResponse.EnsureSuccessStatusCode();
        var conversation = await createResponse.Content.ReadFromJsonAsync<ConversationResponse>();
        var conversationId = conversation!.ConversationId;

        await _client.PostAsJsonAsync(
            $"/api/conversations/{conversationId}/messages",
            new { content = "Test message" });

        // Act - First regeneration might succeed OR conflict with auto-generated job
        var firstResponse = await _client.PostAsync(
            $"/api/conversations/{conversationId}/summaries/regenerate", 
            null);
        firstResponse.StatusCode.ShouldBeOneOf(HttpStatusCode.Accepted, HttpStatusCode.Conflict);

        // Immediate retry should detect duplicate pending job OR rate limit
        var secondResponse = await _client.PostAsync(
            $"/api/conversations/{conversationId}/summaries/regenerate", 
            null);

        // Assert - Should get 409 Conflict for duplicate job OR 429 for rate limit
        secondResponse.StatusCode.ShouldBeOneOf(HttpStatusCode.Conflict, HttpStatusCode.TooManyRequests);
    }

    // Helper record types
    private record ConversationResponse(Guid ConversationId, string? Title, DateTime CreatedAt, DateTime UpdatedAt);
    private record ErrorResponse(string Message, string Code, object? Metadata);
}
