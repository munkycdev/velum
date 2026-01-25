using Velum.Domain.Entities;

namespace Velum.Application.Interfaces;

/// <summary>
/// Handles the actual processing of a summarization job.
/// This is where the AI summarization logic lives.
/// </summary>
public interface ISummarizationJobHandler
{
    /// <summary>
    /// Processes a summarization job.
    /// Generates a summary for the conversation and persists it.
    /// </summary>
    /// <param name="job">The job to process.</param>
    /// <returns>The created summary, or null if the conversation has no messages.</returns>
    Task<ConversationSummary?> HandleAsync(
        SummarizationJob job,
        CancellationToken cancellationToken = default);
}
