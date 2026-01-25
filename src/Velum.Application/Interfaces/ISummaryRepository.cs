using Velum.Domain.Entities;

namespace Velum.Application.Interfaces;

/// <summary>
/// Repository for conversation summary operations.
/// Summaries are derived artifacts with full provenance tracking.
/// </summary>
public interface ISummaryRepository
{
    /// <summary>
    /// Gets the current (active) summary for a conversation, if one exists.
    /// Includes message references for provenance.
    /// </summary>
    Task<ConversationSummary?> GetCurrentSummaryAsync(
        Guid conversationId, 
        Guid userId, 
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Gets the summary history for a conversation, ordered by version descending.
    /// </summary>
    Task<IReadOnlyList<ConversationSummary>> GetSummaryHistoryAsync(
        Guid conversationId, 
        Guid userId, 
        int? limit = null,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Gets the next version number for a conversation's summaries.
    /// </summary>
    Task<int> GetNextVersionAsync(
        Guid conversationId, 
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Creates a new summary, superseding any existing current summary.
    /// The new summary becomes the current one.
    /// </summary>
    /// <param name="conversationId">The conversation to summarize.</param>
    /// <param name="userId">The user who owns the conversation.</param>
    /// <param name="content">The summary text.</param>
    /// <param name="modelIdentifier">The model/strategy used for generation.</param>
    /// <param name="sourceMessageIds">The message IDs this summary was derived from (provenance).</param>
    /// <param name="jobId">Optional reference to the job that produced this summary.</param>
    /// <returns>The created summary.</returns>
    Task<ConversationSummary> CreateSummaryAsync(
        Guid conversationId,
        Guid userId,
        string content,
        string modelIdentifier,
        IReadOnlyList<Guid> sourceMessageIds,
        Guid? jobId = null,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Invalidates the current summary for a conversation due to source data changes.
    /// </summary>
    /// <param name="conversationId">The conversation whose summary should be invalidated.</param>
    /// <param name="userId">The user who owns the conversation.</param>
    /// <param name="reason">The reason for invalidation.</param>
    /// <returns>The invalidated summary, or null if no current summary existed.</returns>
    Task<ConversationSummary?> InvalidateCurrentSummaryAsync(
        Guid conversationId,
        Guid userId,
        string reason,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Finds all summaries that reference a specific message.
    /// Used for invalidation when messages change.
    /// </summary>
    Task<IReadOnlyList<ConversationSummary>> GetSummariesReferencingMessageAsync(
        Guid messageId,
        CancellationToken cancellationToken = default);
}
