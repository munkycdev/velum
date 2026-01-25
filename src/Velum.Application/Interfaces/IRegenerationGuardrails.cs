using Velum.Application.DTOs;

namespace Velum.Application.Interfaces;

/// <summary>
/// Service that enforces regeneration guardrails to prevent abuse and system instability.
/// 
/// Implements two layers of rate limiting:
/// 1. Conversation-level: Prevents spam on a single conversation
/// 2. User-level: Prevents abuse across all of a user's conversations
/// 
/// These guardrails are enforced server-side and cannot be bypassed by the client.
/// </summary>
public interface IRegenerationGuardrails
{
    /// <summary>
    /// Checks whether a summary regeneration request should be allowed.
    /// Enforces both conversation-level and user-level rate limits.
    /// </summary>
    /// <param name="conversationId">The conversation requesting regeneration.</param>
    /// <param name="userId">The user making the request.</param>
    /// <param name="cancellationToken">Cancellation token.</param>
    /// <returns>Result indicating whether regeneration is allowed and why.</returns>
    Task<RegenerationGuardrailsResult> CheckRegenerationAllowedAsync(
        Guid conversationId,
        Guid userId,
        CancellationToken cancellationToken = default);
}
