using Velum.Domain.Entities;

namespace Velum.Application.Interfaces;

public interface IConversationRepository
{
    /// <summary>
    /// Creates a new conversation for the specified user.
    /// </summary>
    Task<Conversation> CreateAsync(Guid userId, string? title, CancellationToken cancellationToken = default);

    /// <summary>
    /// Gets a conversation by ID, ensuring it belongs to the specified user.
    /// </summary>
    Task<Conversation?> GetByIdAsync(Guid conversationId, Guid userId, CancellationToken cancellationToken = default);

    /// <summary>
    /// Gets recent conversations for a user, ordered by UpdatedAt descending.
    /// </summary>
    Task<IReadOnlyList<Conversation>> GetRecentAsync(Guid userId, int limit = 20, CancellationToken cancellationToken = default);

    /// <summary>
    /// Updates the conversation title.
    /// </summary>
    Task UpdateTitleAsync(Guid conversationId, Guid userId, string? newTitle, CancellationToken cancellationToken = default);

    /// <summary>
    /// Deletes a conversation and all related messages/summaries.
    /// </summary>
    Task DeleteAsync(Guid conversationId, Guid userId, CancellationToken cancellationToken = default);

    /// <summary>
    /// Adds a message to a conversation atomically, updating the conversation's UpdatedAt timestamp.
    /// Returns the created message with its assigned SequenceNumber.
    /// </summary>
    Task<Message> AddMessageAsync(Guid conversationId, Guid userId, MessageRole role, string content, CancellationToken cancellationToken = default);

    /// <summary>
    /// Gets messages for a conversation in sequence order.
    /// </summary>
    Task<IReadOnlyList<Message>> GetMessagesAsync(Guid conversationId, Guid userId, int? skip = null, int? take = null, CancellationToken cancellationToken = default);

    /// <summary>
    /// Gets the most recent N messages for context window assembly.
    /// </summary>
    Task<IReadOnlyList<Message>> GetRecentMessagesAsync(Guid conversationId, Guid userId, int count, CancellationToken cancellationToken = default);

    /// <summary>
    /// Gets all message IDs for a conversation (for summarization provenance).
    /// </summary>
    Task<IReadOnlyList<Guid>> GetAllMessageIdsAsync(Guid conversationId, Guid userId, CancellationToken cancellationToken = default);
    
    /// <summary>
    /// Records that a regeneration was requested for this conversation (for rate limiting).
    /// </summary>
    Task RecordRegenerationRequestAsync(Guid conversationId, Guid userId, CancellationToken cancellationToken = default);
}
