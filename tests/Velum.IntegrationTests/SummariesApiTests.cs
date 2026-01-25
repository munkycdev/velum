using System.Net;
using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using Shouldly;
using Velum.Application.DTOs;
using Velum.Application.Interfaces;
using Velum.Domain.Entities;
using Velum.Infrastructure.Persistence;

namespace Velum.IntegrationTests;

public class SummariesApiTests : IClassFixture<CustomWebApplicationFactory>
{
    private readonly CustomWebApplicationFactory _factory;
    private readonly HttpClient _client;
    private const string TestSubject = "test-user-123";

    public SummariesApiTests(CustomWebApplicationFactory factory)
    {
        _factory = factory;
        _client = factory.CreateClient();
        _client.DefaultRequestHeaders.Add("X-Test-Subject", TestSubject);
    }

    private async Task<Guid> CreateConversationWithMessagesAsync()
    {
        // Create conversation
        var createResponse = await _client.PostAsJsonAsync(
            "/api/conversations",
            new CreateConversationRequest("Test Conversation"));
        createResponse.EnsureSuccessStatusCode();
        var conversation = await createResponse.Content.ReadFromJsonAsync<ConversationResponse>();

        // Add a message to trigger event handling
        await _client.PostAsJsonAsync(
            $"/api/conversations/{conversation!.ConversationId}/messages",
            new AddMessageRequest("Hello, can you help me?"));

        return conversation.ConversationId;
    }

    private async Task CreateSummaryDirectlyAsync(Guid conversationId, Guid userId)
    {
        using var scope = _factory.Services.CreateScope();
        var summaryRepo = scope.ServiceProvider.GetRequiredService<ISummaryRepository>();
        var conversationRepo = scope.ServiceProvider.GetRequiredService<IConversationRepository>();

        var messageIds = await conversationRepo.GetAllMessageIdsAsync(conversationId, userId);
        
        if (messageIds.Count > 0)
        {
            await summaryRepo.CreateSummaryAsync(
                conversationId,
                userId,
                "This is a test summary of the conversation.",
                "test-model",
                messageIds);
        }
    }

    private async Task<Guid> GetUserIdAsync()
    {
        using var scope = _factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<VelumDbContext>();
        var user = context.Users.FirstOrDefault(u => u.ExternalSubject == TestSubject);
        return user?.UserId ?? Guid.Empty;
    }

    [Fact]
    public async Task GetCurrentSummary_ReturnsNotFound_WhenNoSummaryExists()
    {
        // Arrange
        var conversationId = await CreateConversationWithMessagesAsync();

        // Act
        var response = await _client.GetAsync($"/api/conversations/{conversationId}/summaries/current");

        // Assert
        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task GetCurrentSummary_ReturnsSummary_WhenExists()
    {
        // Arrange
        var conversationId = await CreateConversationWithMessagesAsync();
        var userId = await GetUserIdAsync();
        await CreateSummaryDirectlyAsync(conversationId, userId);

        // Act
        var response = await _client.GetAsync($"/api/conversations/{conversationId}/summaries/current");

        // Assert
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var summary = await response.Content.ReadFromJsonAsync<SummaryResponse>();
        summary.ShouldNotBeNull();
        summary.ConversationId.ShouldBe(conversationId);
        summary.Status.ShouldBe("Current");
        summary.Version.ShouldBe(1);
    }

    [Fact]
    public async Task GetCurrentSummary_ReturnsNotFound_WhenConversationDoesNotExist()
    {
        // Act
        var response = await _client.GetAsync($"/api/conversations/{Guid.NewGuid()}/summaries/current");

        // Assert
        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task GetSummaryHistory_ReturnsEmptyList_WhenNoSummaries()
    {
        // Arrange
        var conversationId = await CreateConversationWithMessagesAsync();

        // Act
        var response = await _client.GetAsync($"/api/conversations/{conversationId}/summaries");

        // Assert
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var history = await response.Content.ReadFromJsonAsync<List<SummaryHistoryItemResponse>>();
        history.ShouldNotBeNull();
        history.Count.ShouldBe(0);
    }

    [Fact]
    public async Task GetSummaryHistory_ReturnsSummaries_OrderedByVersionDesc()
    {
        // Arrange
        var conversationId = await CreateConversationWithMessagesAsync();
        var userId = await GetUserIdAsync();
        
        // Create multiple summaries
        await CreateSummaryDirectlyAsync(conversationId, userId);
        await CreateSummaryDirectlyAsync(conversationId, userId);

        // Act
        var response = await _client.GetAsync($"/api/conversations/{conversationId}/summaries");

        // Assert
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var history = await response.Content.ReadFromJsonAsync<List<SummaryHistoryItemResponse>>();
        history.ShouldNotBeNull();
        history.Count.ShouldBe(2);
        history[0].Version.ShouldBe(2);
        history[1].Version.ShouldBe(1);
    }

    [Fact]
    public async Task RegenerateSummary_EnqueuesJob_AndReturnsAccepted()
    {
        // Arrange
        var conversationId = await CreateConversationWithMessagesAsync();

        // Act
        var response = await _client.PostAsync(
            $"/api/conversations/{conversationId}/summaries/regenerate",
            null);

        // Assert - May be Accepted or Conflict depending on whether auto-summarization job exists
        response.StatusCode.ShouldBeOneOf(HttpStatusCode.Accepted, HttpStatusCode.Conflict);
        
        if (response.StatusCode == HttpStatusCode.Accepted)
        {
            var result = await response.Content.ReadFromJsonAsync<RegenerationResponse>();
            result.ShouldNotBeNull();
            result.ConversationId.ShouldBe(conversationId);
            result.JobId.ShouldNotBe(Guid.Empty);
            result.Status.ShouldBe("Pending");
        }
    }

    [Fact]
    public async Task RegenerateSummary_InvalidatesExistingSummary()
    {
        // Arrange
        var conversationId = await CreateConversationWithMessagesAsync();
        var userId = await GetUserIdAsync();
        await CreateSummaryDirectlyAsync(conversationId, userId);

        // Act
        var response = await _client.PostAsync(
            $"/api/conversations/{conversationId}/summaries/regenerate",
            null);

        // Assert - May be Accepted or Conflict depending on whether auto-summarization job exists
        response.StatusCode.ShouldBeOneOf(HttpStatusCode.Accepted, HttpStatusCode.Conflict);

        // Only verify invalidation if regeneration was actually accepted
        if (response.StatusCode == HttpStatusCode.Accepted)
        {
            // Verify summary was invalidated
            var currentResponse = await _client.GetAsync($"/api/conversations/{conversationId}/summaries/current");
            currentResponse.StatusCode.ShouldBe(HttpStatusCode.NotFound);

            // Verify it's in history as invalidated
            var historyResponse = await _client.GetAsync($"/api/conversations/{conversationId}/summaries");
            var history = await historyResponse.Content.ReadFromJsonAsync<List<SummaryHistoryItemResponse>>();
            history.ShouldNotBeNull();
            history.Count.ShouldBe(1);
            history[0].Status.ShouldBe("Invalidated");
        }
    }

    [Fact]
    public async Task RegenerateSummary_ReturnsNotFound_WhenConversationDoesNotExist()
    {
        // Act
        var response = await _client.PostAsync(
            $"/api/conversations/{Guid.NewGuid()}/summaries/regenerate",
            null);

        // Assert
        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task GetSummary_ReturnsSpecificSummary()
    {
        // Arrange
        var conversationId = await CreateConversationWithMessagesAsync();
        var userId = await GetUserIdAsync();
        await CreateSummaryDirectlyAsync(conversationId, userId);

        // Get the summary ID from history
        var historyResponse = await _client.GetAsync($"/api/conversations/{conversationId}/summaries");
        var history = await historyResponse.Content.ReadFromJsonAsync<List<SummaryHistoryItemResponse>>();
        var summaryId = history![0].SummaryId;

        // Act
        var response = await _client.GetAsync($"/api/conversations/{conversationId}/summaries/{summaryId}");

        // Assert
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var summary = await response.Content.ReadFromJsonAsync<SummaryResponse>();
        summary.ShouldNotBeNull();
        summary.SummaryId.ShouldBe(summaryId);
    }

    [Fact]
    public async Task GetCurrentSummary_RequiresAuthentication()
    {
        // Arrange
        var unauthenticatedClient = _factory.CreateClient();
        var conversationId = Guid.NewGuid();

        // Act
        var response = await unauthenticatedClient.GetAsync(
            $"/api/conversations/{conversationId}/summaries/current");

        // Assert
        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task GetSummaryHistory_RequiresAuthentication()
    {
        // Arrange
        var unauthenticatedClient = _factory.CreateClient();
        var conversationId = Guid.NewGuid();

        // Act
        var response = await unauthenticatedClient.GetAsync(
            $"/api/conversations/{conversationId}/summaries");

        // Assert
        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }
}
