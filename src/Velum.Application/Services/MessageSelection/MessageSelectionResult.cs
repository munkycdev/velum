using Velum.Domain.Entities;

namespace Velum.Application.Services.MessageSelection;

/// <summary>
/// Result of a message selection operation.
/// Contains the selected messages plus metadata about how they were chosen.
/// 
/// This metadata is essential for:
/// - Provenance tracking (which messages were actually used)
/// - Debugging selection logic
/// - Future audit trails
/// - Potential user-facing explanations of what was summarized
/// </summary>
public record MessageSelectionResult(
    /// <summary>
    /// The messages selected for summarization, in the order they should be processed.
    /// Typically ordered by SequenceNumber ascending.
    /// </summary>
    IReadOnlyList<Message> SelectedMessages,
    
    /// <summary>
    /// Name of the strategy that performed this selection.
    /// Matches IMessageSelectionStrategy.StrategyName.
    /// </summary>
    string StrategyName,
    
    /// <summary>
    /// Optional metadata about the selection process.
    /// 
    /// Examples for future strategies:
    /// - "WindowSize": 50 (if using a sliding window)
    /// - "RecencyBias": true (if prioritizing recent messages)
    /// - "TopicFilter": "career planning" (if filtering by topic)
    /// - "TotalAvailable": 150 (total messages in conversation)
    /// 
    /// Current AllMessagesStrategy leaves this null or empty.
    /// </summary>
    Dictionary<string, object>? Metadata = null
)
{
    /// <summary>
    /// Convenience property: Message IDs in selection order.
    /// Used for provenance tracking when creating summaries.
    /// </summary>
    public IReadOnlyList<Guid> SelectedMessageIds => 
        SelectedMessages.Select(m => m.MessageId).ToList();
}
