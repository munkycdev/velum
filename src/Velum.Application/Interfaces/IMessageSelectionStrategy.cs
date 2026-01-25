using Velum.Application.Services.MessageSelection;

namespace Velum.Application.Interfaces;

/// <summary>
/// Strategy for selecting which messages to include when generating a conversation summary.
/// 
/// This abstraction exists to prevent future refactors when Stage 2+ introduce
/// more sophisticated selection logic (e.g., windowing, recency bias, topic filtering).
/// 
/// The strategy is currently system-wide (injected as singleton), but the interface
/// is designed to support conversation-specific strategies in the future.
/// </summary>
public interface IMessageSelectionStrategy
{
    /// <summary>
    /// Human-readable name of this strategy.
    /// Used for logging, debugging, and storing which strategy was used.
    /// </summary>
    string StrategyName { get; }
    
    /// <summary>
    /// Selects messages from a conversation that should be included in summary generation.
    /// </summary>
    /// <param name="conversationId">The conversation to select messages from.</param>
    /// <param name="userId">The user who owns the conversation (for security scoping).</param>
    /// <param name="cancellationToken">Cancellation token.</param>
    /// <returns>Result containing selected messages and metadata about the selection.</returns>
    Task<MessageSelectionResult> SelectMessagesAsync(
        Guid conversationId,
        Guid userId,
        CancellationToken cancellationToken = default);
}
