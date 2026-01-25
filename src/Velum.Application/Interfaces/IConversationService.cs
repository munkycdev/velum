using Velum.Domain.Entities;

namespace Velum.Application.Interfaces;

/// <summary>
/// Result of adding a user message and getting an AI response.
/// </summary>
public record ConversationExchangeResult(
    Message UserMessage,
    Message AssistantMessage,
    AIResponse AIMetadata
);

/// <summary>
/// Service for orchestrating conversation operations.
/// </summary>
public interface IConversationService
{
    /// <summary>
    /// Creates a new conversation for the current user.
    /// </summary>
    Task<Conversation> CreateConversationAsync(string? title, CancellationToken cancellationToken = default);

    /// <summary>
    /// Gets a conversation by ID for the current user.
    /// </summary>
    Task<Conversation?> GetConversationAsync(Guid conversationId, CancellationToken cancellationToken = default);

    /// <summary>
    /// Gets recent conversations for the current user.
    /// </summary>
    Task<IReadOnlyList<Conversation>> GetRecentConversationsAsync(int limit = 20, CancellationToken cancellationToken = default);

    /// <summary>
    /// Adds a user message to a conversation and gets an AI response.
    /// This is the primary interaction method - it:
    /// 1. Persists the user message
    /// 2. Assembles AI context (recent messages + summary)
    /// 3. Calls AI service
    /// 4. Persists the assistant response
    /// Returns both messages and AI metadata.
    /// </summary>
    Task<ConversationExchangeResult> AddUserMessageAndGetAIResponseAsync(
        Guid conversationId, 
        string userMessage, 
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Gets messages for a conversation.
    /// </summary>
    Task<IReadOnlyList<Message>> GetMessagesAsync(Guid conversationId, int? skip = null, int? take = null, CancellationToken cancellationToken = default);

    /// <summary>
    /// Updates conversation title.
    /// </summary>
    Task UpdateTitleAsync(Guid conversationId, string? newTitle, CancellationToken cancellationToken = default);

    /// <summary>
    /// Deletes a conversation.
    /// </summary>
    Task DeleteConversationAsync(Guid conversationId, CancellationToken cancellationToken = default);
}
