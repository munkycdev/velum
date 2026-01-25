using System.Net;
using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using Shouldly;
using Velum.Infrastructure.Persistence;

namespace Velum.IntegrationTests;

public class ConversationsApiTests : IClassFixture<VelumWebApplicationFactory>
{
    private readonly VelumWebApplicationFactory _factory;
    private readonly HttpClient _client;
    private readonly string _testSubject;

    public ConversationsApiTests(VelumWebApplicationFactory factory)
    {
        _factory = factory;
        _client = _factory.CreateClient();
        _testSubject = $"auth0|conv-test-{Guid.NewGuid()}";
        _client.DefaultRequestHeaders.Add("X-Test-Subject", _testSubject);
    }

    #region Create Conversation Tests

    [Fact]
    public async Task CreateConversation_WithTitle_ReturnsCreatedConversation()
    {
        // Arrange
        var request = new CreateConversationRequest("My Test Conversation");

        // Act
        var response = await _client.PostAsJsonAsync("/api/conversations", request);

        // Assert
        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        response.Headers.Location.ShouldNotBeNull();

        var result = await response.Content.ReadFromJsonAsync<ConversationResponse>();
        result.ShouldNotBeNull();
        result.ConversationId.ShouldNotBe(Guid.Empty);
        result.Title.ShouldBe("My Test Conversation");
        result.CreatedAt.ShouldBeInRange(DateTime.UtcNow.AddMinutes(-1), DateTime.UtcNow.AddMinutes(1));
        result.UpdatedAt.ShouldBe(result.CreatedAt);
    }

    [Fact]
    public async Task CreateConversation_WithNullTitle_ReturnsCreatedConversation()
    {
        // Arrange
        var request = new CreateConversationRequest(null);

        // Act
        var response = await _client.PostAsJsonAsync("/api/conversations", request);

        // Assert
        response.StatusCode.ShouldBe(HttpStatusCode.Created);

        var result = await response.Content.ReadFromJsonAsync<ConversationResponse>();
        result.ShouldNotBeNull();
        result.Title.ShouldBeNull();
    }

    [Fact]
    public async Task CreateConversation_UnauthenticatedRequest_ReturnsUnauthorizedOrBadRequest()
    {
        // Arrange
        var unauthenticatedClient = _factory.CreateClient();
        var request = new CreateConversationRequest("Test");

        // Act
        var response = await unauthenticatedClient.PostAsJsonAsync("/api/conversations", request);

        // Assert - Either 401 or 400 is acceptable depending on middleware order
        // The key point is that unauthenticated requests cannot create conversations
        response.IsSuccessStatusCode.ShouldBeFalse();
        (response.StatusCode == HttpStatusCode.Unauthorized || response.StatusCode == HttpStatusCode.BadRequest)
            .ShouldBeTrue($"Expected 401 or 400, got {response.StatusCode}");
    }

    #endregion

    #region Get Conversation Tests

    [Fact]
    public async Task GetConversation_ExistingConversation_ReturnsConversation()
    {
        // Arrange
        var createResponse = await _client.PostAsJsonAsync("/api/conversations", new CreateConversationRequest("Test"));
        var created = await createResponse.Content.ReadFromJsonAsync<ConversationResponse>();

        // Act
        var response = await _client.GetAsync($"/api/conversations/{created!.ConversationId}");

        // Assert
        response.StatusCode.ShouldBe(HttpStatusCode.OK);

        var result = await response.Content.ReadFromJsonAsync<ConversationResponse>();
        result.ShouldNotBeNull();
        result.ConversationId.ShouldBe(created.ConversationId);
        result.Title.ShouldBe("Test");
    }

    [Fact]
    public async Task GetConversation_NonExistentConversation_Returns404()
    {
        // Act
        var response = await _client.GetAsync($"/api/conversations/{Guid.NewGuid()}");

        // Assert
        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task GetConversation_OtherUsersConversation_Returns404()
    {
        // Arrange - Create conversation with first user
        var createResponse = await _client.PostAsJsonAsync("/api/conversations", new CreateConversationRequest("Private"));
        var created = await createResponse.Content.ReadFromJsonAsync<ConversationResponse>();

        // Create second user client
        var otherClient = _factory.CreateClient();
        otherClient.DefaultRequestHeaders.Add("X-Test-Subject", $"auth0|other-user-{Guid.NewGuid()}");

        // Act - Try to access with different user
        var response = await otherClient.GetAsync($"/api/conversations/{created!.ConversationId}");

        // Assert - Should not find it (user scoping)
        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    #endregion

    #region List Conversations Tests

    [Fact]
    public async Task GetRecentConversations_ReturnsConversationsOrderedByUpdatedAt()
    {
        // Arrange - Create a fresh client with unique user to isolate test
        var isolatedClient = _factory.CreateClient();
        isolatedClient.DefaultRequestHeaders.Add("X-Test-Subject", $"auth0|list-test-{Guid.NewGuid()}");

        await isolatedClient.PostAsJsonAsync("/api/conversations", new CreateConversationRequest("First"));
        await Task.Delay(50); // Ensure different timestamps
        await isolatedClient.PostAsJsonAsync("/api/conversations", new CreateConversationRequest("Second"));
        await Task.Delay(50);
        await isolatedClient.PostAsJsonAsync("/api/conversations", new CreateConversationRequest("Third"));

        // Act
        var response = await isolatedClient.GetAsync("/api/conversations");

        // Assert
        response.StatusCode.ShouldBe(HttpStatusCode.OK);

        var result = await response.Content.ReadFromJsonAsync<List<ConversationResponse>>();
        result.ShouldNotBeNull();
        result.Count.ShouldBe(3);
        result[0].Title.ShouldBe("Third"); // Most recent first
        result[1].Title.ShouldBe("Second");
        result[2].Title.ShouldBe("First");
    }

    [Fact]
    public async Task GetRecentConversations_RespectsLimit()
    {
        // Arrange - Create a fresh client with unique user
        var isolatedClient = _factory.CreateClient();
        isolatedClient.DefaultRequestHeaders.Add("X-Test-Subject", $"auth0|limit-test-{Guid.NewGuid()}");

        for (int i = 0; i < 5; i++)
        {
            await isolatedClient.PostAsJsonAsync("/api/conversations", new CreateConversationRequest($"Conv {i}"));
        }

        // Act
        var response = await isolatedClient.GetAsync("/api/conversations?limit=2");

        // Assert
        response.StatusCode.ShouldBe(HttpStatusCode.OK);

        var result = await response.Content.ReadFromJsonAsync<List<ConversationResponse>>();
        result.ShouldNotBeNull();
        result.Count.ShouldBe(2);
    }

    [Fact]
    public async Task GetRecentConversations_OnlyReturnsOwnConversations()
    {
        // Arrange - Create conversations with two different users
        var user1Client = _factory.CreateClient();
        user1Client.DefaultRequestHeaders.Add("X-Test-Subject", $"auth0|scope-user1-{Guid.NewGuid()}");
        await user1Client.PostAsJsonAsync("/api/conversations", new CreateConversationRequest("User1 Conv"));

        var user2Client = _factory.CreateClient();
        user2Client.DefaultRequestHeaders.Add("X-Test-Subject", $"auth0|scope-user2-{Guid.NewGuid()}");
        await user2Client.PostAsJsonAsync("/api/conversations", new CreateConversationRequest("User2 Conv"));

        // Act
        var response = await user1Client.GetAsync("/api/conversations");

        // Assert
        var result = await response.Content.ReadFromJsonAsync<List<ConversationResponse>>();
        result.ShouldNotBeNull();
        result.Count.ShouldBe(1);
        result[0].Title.ShouldBe("User1 Conv");
    }

    #endregion

    #region Update Conversation Tests

    [Fact]
    public async Task UpdateConversation_ValidRequest_UpdatesTitle()
    {
        // Arrange
        var createResponse = await _client.PostAsJsonAsync("/api/conversations", new CreateConversationRequest("Original"));
        var created = await createResponse.Content.ReadFromJsonAsync<ConversationResponse>();

        var updateRequest = new UpdateConversationRequest("Updated Title");

        // Act
        var response = await _client.PatchAsJsonAsync($"/api/conversations/{created!.ConversationId}", updateRequest);

        // Assert
        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);

        // Verify the update
        var getResponse = await _client.GetAsync($"/api/conversations/{created.ConversationId}");
        var updated = await getResponse.Content.ReadFromJsonAsync<ConversationResponse>();
        updated!.Title.ShouldBe("Updated Title");
    }

    [Fact]
    public async Task UpdateConversation_SetTitleToNull_Succeeds()
    {
        // Arrange
        var createResponse = await _client.PostAsJsonAsync("/api/conversations", new CreateConversationRequest("Has Title"));
        var created = await createResponse.Content.ReadFromJsonAsync<ConversationResponse>();

        var updateRequest = new UpdateConversationRequest(null);

        // Act
        var response = await _client.PatchAsJsonAsync($"/api/conversations/{created!.ConversationId}", updateRequest);

        // Assert
        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);

        var getResponse = await _client.GetAsync($"/api/conversations/{created.ConversationId}");
        var updated = await getResponse.Content.ReadFromJsonAsync<ConversationResponse>();
        updated!.Title.ShouldBeNull();
    }

    [Fact]
    public async Task UpdateConversation_NonExistentConversation_Returns404()
    {
        // Arrange
        var updateRequest = new UpdateConversationRequest("New Title");

        // Act
        var response = await _client.PatchAsJsonAsync($"/api/conversations/{Guid.NewGuid()}", updateRequest);

        // Assert
        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    #endregion

    #region Delete Conversation Tests

    [Fact]
    public async Task DeleteConversation_ExistingConversation_DeletesSuccessfully()
    {
        // Arrange
        var createResponse = await _client.PostAsJsonAsync("/api/conversations", new CreateConversationRequest("To Delete"));
        var created = await createResponse.Content.ReadFromJsonAsync<ConversationResponse>();

        // Act
        var response = await _client.DeleteAsync($"/api/conversations/{created!.ConversationId}");

        // Assert
        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);

        // Verify deletion
        var getResponse = await _client.GetAsync($"/api/conversations/{created.ConversationId}");
        getResponse.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task DeleteConversation_NonExistentConversation_Returns404()
    {
        // Act
        var response = await _client.DeleteAsync($"/api/conversations/{Guid.NewGuid()}");

        // Assert
        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task DeleteConversation_OtherUsersConversation_Returns404()
    {
        // Arrange - Create conversation with first user
        var createResponse = await _client.PostAsJsonAsync("/api/conversations", new CreateConversationRequest("Protected"));
        var created = await createResponse.Content.ReadFromJsonAsync<ConversationResponse>();

        // Create second user client
        var otherClient = _factory.CreateClient();
        otherClient.DefaultRequestHeaders.Add("X-Test-Subject", $"auth0|attacker-{Guid.NewGuid()}");

        // Act - Try to delete with different user
        var response = await otherClient.DeleteAsync($"/api/conversations/{created!.ConversationId}");

        // Assert
        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);

        // Verify original conversation still exists
        var getResponse = await _client.GetAsync($"/api/conversations/{created.ConversationId}");
        getResponse.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    #endregion

    #region Messages Tests

    [Fact]
    public async Task GetMessages_EmptyConversation_ReturnsEmptyList()
    {
        // Arrange
        var createResponse = await _client.PostAsJsonAsync("/api/conversations", new CreateConversationRequest("Empty"));
        var created = await createResponse.Content.ReadFromJsonAsync<ConversationResponse>();

        // Act
        var response = await _client.GetAsync($"/api/conversations/{created!.ConversationId}/messages");

        // Assert
        response.StatusCode.ShouldBe(HttpStatusCode.OK);

        var result = await response.Content.ReadFromJsonAsync<List<MessageResponse>>();
        result.ShouldNotBeNull();
        result.ShouldBeEmpty();
    }

    [Fact]
    public async Task AddMessage_ValidRequest_ReturnsUserAndAssistantMessages()
    {
        // Arrange
        var createResponse = await _client.PostAsJsonAsync("/api/conversations", new CreateConversationRequest("Chat"));
        var created = await createResponse.Content.ReadFromJsonAsync<ConversationResponse>();

        var messageRequest = new AddMessageRequest("Hello, AI!");

        // Act
        var response = await _client.PostAsJsonAsync($"/api/conversations/{created!.ConversationId}/messages", messageRequest);

        // Assert
        response.StatusCode.ShouldBe(HttpStatusCode.Created);

        var result = await response.Content.ReadFromJsonAsync<ConversationExchangeResponse>();
        result.ShouldNotBeNull();
        
        // User message
        result.UserMessage.ShouldNotBeNull();
        result.UserMessage.Content.ShouldBe("Hello, AI!");
        result.UserMessage.Role.ShouldBe("User");
        result.UserMessage.SequenceNumber.ShouldBe(1);

        // Assistant message
        result.AssistantMessage.ShouldNotBeNull();
        result.AssistantMessage.Role.ShouldBe("Assistant");
        result.AssistantMessage.SequenceNumber.ShouldBe(2);
        result.AssistantMessage.Content.ShouldNotBeNullOrEmpty();

        // AI Metadata
        result.AIMetadata.ShouldNotBeNull();
        result.AIMetadata.Model.ShouldNotBeNullOrEmpty();
    }

    [Fact]
    public async Task AddMessage_MultipleMessages_CorrectSequenceNumbers()
    {
        // Arrange
        var createResponse = await _client.PostAsJsonAsync("/api/conversations", new CreateConversationRequest("Multi"));
        var created = await createResponse.Content.ReadFromJsonAsync<ConversationResponse>();

        // Act - Send two messages
        await _client.PostAsJsonAsync($"/api/conversations/{created!.ConversationId}/messages", new AddMessageRequest("First"));
        await _client.PostAsJsonAsync($"/api/conversations/{created.ConversationId}/messages", new AddMessageRequest("Second"));

        // Get all messages
        var response = await _client.GetAsync($"/api/conversations/{created.ConversationId}/messages");
        var messages = await response.Content.ReadFromJsonAsync<List<MessageResponse>>();

        // Assert
        messages.ShouldNotBeNull();
        messages.Count.ShouldBe(4); // 2 user + 2 assistant

        messages[0].SequenceNumber.ShouldBe(1);
        messages[0].Role.ShouldBe("User");
        messages[0].Content.ShouldBe("First");

        messages[1].SequenceNumber.ShouldBe(2);
        messages[1].Role.ShouldBe("Assistant");

        messages[2].SequenceNumber.ShouldBe(3);
        messages[2].Role.ShouldBe("User");
        messages[2].Content.ShouldBe("Second");

        messages[3].SequenceNumber.ShouldBe(4);
        messages[3].Role.ShouldBe("Assistant");
    }

    [Fact]
    public async Task AddMessage_NonExistentConversation_Returns404()
    {
        // Arrange
        var messageRequest = new AddMessageRequest("Hello");

        // Act
        var response = await _client.PostAsJsonAsync($"/api/conversations/{Guid.NewGuid()}/messages", messageRequest);

        // Assert
        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task AddMessage_UpdatesConversationTimestamp()
    {
        // Arrange
        var createResponse = await _client.PostAsJsonAsync("/api/conversations", new CreateConversationRequest("Timestamp Test"));
        var created = await createResponse.Content.ReadFromJsonAsync<ConversationResponse>();
        var originalUpdatedAt = created!.UpdatedAt;

        await Task.Delay(50); // Ensure time difference

        // Act
        await _client.PostAsJsonAsync($"/api/conversations/{created.ConversationId}/messages", new AddMessageRequest("Update"));

        // Assert
        var getResponse = await _client.GetAsync($"/api/conversations/{created.ConversationId}");
        var updated = await getResponse.Content.ReadFromJsonAsync<ConversationResponse>();
        updated!.UpdatedAt.ShouldBeGreaterThan(originalUpdatedAt);
    }

    [Fact]
    public async Task GetMessages_WithSkipAndTake_ReturnsPaginatedResults()
    {
        // Arrange
        var createResponse = await _client.PostAsJsonAsync("/api/conversations", new CreateConversationRequest("Paginate"));
        var created = await createResponse.Content.ReadFromJsonAsync<ConversationResponse>();

        // Add 3 messages (6 total with AI responses)
        await _client.PostAsJsonAsync($"/api/conversations/{created!.ConversationId}/messages", new AddMessageRequest("One"));
        await _client.PostAsJsonAsync($"/api/conversations/{created.ConversationId}/messages", new AddMessageRequest("Two"));
        await _client.PostAsJsonAsync($"/api/conversations/{created.ConversationId}/messages", new AddMessageRequest("Three"));

        // Act - Skip first 2, take 2
        var response = await _client.GetAsync($"/api/conversations/{created.ConversationId}/messages?skip=2&take=2");
        var messages = await response.Content.ReadFromJsonAsync<List<MessageResponse>>();

        // Assert
        messages.ShouldNotBeNull();
        messages.Count.ShouldBe(2);
        messages[0].SequenceNumber.ShouldBe(3); // Third message (user "Two")
        messages[1].SequenceNumber.ShouldBe(4); // Fourth message (AI response)
    }

    [Fact]
    public async Task GetMessages_OtherUsersConversation_Returns404()
    {
        // Arrange - Create conversation with first user
        var createResponse = await _client.PostAsJsonAsync("/api/conversations", new CreateConversationRequest("Private Messages"));
        var created = await createResponse.Content.ReadFromJsonAsync<ConversationResponse>();

        // Create second user client
        var otherClient = _factory.CreateClient();
        otherClient.DefaultRequestHeaders.Add("X-Test-Subject", $"auth0|snooper-{Guid.NewGuid()}");

        // Act
        var response = await otherClient.GetAsync($"/api/conversations/{created!.ConversationId}/messages");

        // Assert
        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    #endregion

    #region Database Verification Tests

    [Fact]
    public async Task CreateConversation_PersistsToDatabase()
    {
        // Arrange & Act
        var createResponse = await _client.PostAsJsonAsync("/api/conversations", new CreateConversationRequest("Persisted"));
        var created = await createResponse.Content.ReadFromJsonAsync<ConversationResponse>();

        // Assert - Verify in database
        using var scope = _factory.Services.CreateScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<VelumDbContext>();

        var conversation = await dbContext.Conversations.FindAsync(created!.ConversationId);
        conversation.ShouldNotBeNull();
        conversation.Title.ShouldBe("Persisted");
    }

    [Fact]
    public async Task DeleteConversation_RemovesConversationFromDatabase()
    {
        // Arrange
        var createResponse = await _client.PostAsJsonAsync("/api/conversations", new CreateConversationRequest("To Remove"));
        var created = await createResponse.Content.ReadFromJsonAsync<ConversationResponse>();

        // Verify conversation exists in database
        using (var scope = _factory.Services.CreateScope())
        {
            var dbContext = scope.ServiceProvider.GetRequiredService<VelumDbContext>();
            var conversation = await dbContext.Conversations.FindAsync(created!.ConversationId);
            conversation.ShouldNotBeNull();
        }

        // Act - Delete conversation via API
        var deleteResponse = await _client.DeleteAsync($"/api/conversations/{created!.ConversationId}");
        deleteResponse.StatusCode.ShouldBe(HttpStatusCode.NoContent);

        // Assert - Conversation should be gone from database
        using (var scope = _factory.Services.CreateScope())
        {
            var dbContext = scope.ServiceProvider.GetRequiredService<VelumDbContext>();
            var conversation = await dbContext.Conversations.FindAsync(created.ConversationId);
            conversation.ShouldBeNull();
        }
    }

    [Fact]
    public async Task AddMessage_PersistsMessagesToDatabase()
    {
        // Arrange
        var createResponse = await _client.PostAsJsonAsync("/api/conversations", new CreateConversationRequest("Message Persist"));
        var created = await createResponse.Content.ReadFromJsonAsync<ConversationResponse>();

        // Act
        await _client.PostAsJsonAsync($"/api/conversations/{created!.ConversationId}/messages", new AddMessageRequest("Test message"));

        // Assert - Verify messages in database
        using var scope = _factory.Services.CreateScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<VelumDbContext>();
        
        var messages = dbContext.Messages
            .Where(m => m.ConversationId == created.ConversationId)
            .OrderBy(m => m.SequenceNumber)
            .ToList();

        messages.Count.ShouldBe(2); // User + Assistant
        messages[0].Content.ShouldBe("Test message");
        messages[0].Role.ShouldBe(Velum.Domain.Entities.MessageRole.User);
        messages[1].Role.ShouldBe(Velum.Domain.Entities.MessageRole.Assistant);
    }

    #endregion

    // DTOs for test deserialization
    private record CreateConversationRequest(string? Title);
    private record UpdateConversationRequest(string? Title);
    private record AddMessageRequest(string Content);
    private record ConversationResponse(Guid ConversationId, string? Title, DateTime CreatedAt, DateTime UpdatedAt);
    private record MessageResponse(Guid MessageId, int SequenceNumber, string Role, string Content, DateTime CreatedAt);
    private record ConversationExchangeResponse(MessageResponse UserMessage, MessageResponse AssistantMessage, AIMetadataResponse AIMetadata);
    private record AIMetadataResponse(string Model, int PromptTokens, int CompletionTokens);
}
