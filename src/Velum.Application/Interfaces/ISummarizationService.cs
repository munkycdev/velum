using Velum.Domain.Entities;

namespace Velum.Application.Interfaces;

/// <summary>
/// Request for generating a conversation summary.
/// </summary>
public record SummarizationRequest(
    Guid ConversationId,
    IReadOnlyList<Message> Messages
);

/// <summary>
/// Result of a summarization operation.
/// </summary>
public record SummarizationResult(
    string SummaryText,
    string ModelIdentifier,
    IReadOnlyList<Guid> SourceMessageIds
);

/// <summary>
/// Service for generating conversation summaries.
/// Wraps the AI service with summarization-specific prompting and logic.
/// 
/// Message selection is performed by an IMessageSelectionStrategy, allowing
/// future stages to customize which messages are included in summaries
/// (e.g., windowing, recency bias, topic filtering).
/// </summary>
public interface ISummarizationService
{
    /// <summary>
    /// Generates a summary for the provided messages.
    /// The summary describes what was discussed without interpretation or speculation.
    /// </summary>
    Task<SummarizationResult> GenerateSummaryAsync(
        SummarizationRequest request,
        CancellationToken cancellationToken = default);
}
