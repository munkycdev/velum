using Microsoft.Extensions.Logging;
using Velum.Application.DTOs;
using Velum.Application.Interfaces;
using Velum.Infrastructure.Logging;

namespace Velum.Infrastructure.Services;

/// <summary>
/// Implements regeneration guardrails with dual-scoped rate limiting.
/// 
/// Rate limiting rules:
/// 1. Conversation-level: Minimum 60 seconds between regeneration requests per conversation
/// 2. User-level: Maximum 10 regeneration requests per user per hour
/// 
/// These limits prevent both accidental and intentional abuse of the summarization system.
/// </summary>
public class RegenerationGuardrails : IRegenerationGuardrails
{
    private readonly IConversationRepository _conversationRepository;
    private readonly ISummarizationJobRepository _jobRepository;
    private readonly ILogger<RegenerationGuardrails> _logger;
    
    // Rate limit configuration
    private static readonly TimeSpan ConversationRateLimitWindow = TimeSpan.FromSeconds(60);
    private const int UserHourlyLimit = 10;
    private static readonly TimeSpan UserRateLimitWindow = TimeSpan.FromHours(1);

    public RegenerationGuardrails(
        IConversationRepository conversationRepository,
        ISummarizationJobRepository jobRepository,
        ILogger<RegenerationGuardrails> logger)
    {
        _conversationRepository = conversationRepository;
        _jobRepository = jobRepository;
        _logger = logger;
    }

    /// <inheritdoc />
    public async Task<RegenerationGuardrailsResult> CheckRegenerationAllowedAsync(
        Guid conversationId,
        Guid userId,
        CancellationToken cancellationToken = default)
    {
        // Check 1: Is there already a pending or processing job for this conversation?
        var existingJob = await _jobRepository.GetPendingJobForConversationAsync(
            conversationId, 
            cancellationToken);
        
        if (existingJob != null)
        {
            _logger.LogWarning(
                LogEventIds.DuplicateJobDetected,
                "Regeneration rejected for conversation {ConversationId}: Job {JobId} already {Status}",
                conversationId,
                existingJob.JobId,
                existingJob.Status);
            
            return RegenerationGuardrailsResult.Rejected(
                RejectionCode.JobAlreadyPending,
                $"A summary regeneration is already {existingJob.Status.ToString().ToLowerInvariant()} for this conversation.",
                new Dictionary<string, object>
                {
                    { "ExistingJobId", existingJob.JobId },
                    { "ExistingJobStatus", existingJob.Status.ToString() }
                });
        }

        // Check 2: Conversation-level rate limit
        var conversation = await _conversationRepository.GetByIdAsync(userId, conversationId, cancellationToken);
        if (conversation == null)
        {
            // Conversation doesn't exist or user doesn't own it - let the caller handle this
            // This method only enforces rate limits, not authorization
            _logger.LogWarning(
                "Regeneration check for non-existent or unauthorized conversation {ConversationId} by user {UserId}",
                conversationId,
                userId);
            
            return RegenerationGuardrailsResult.Allowed();
        }

        if (conversation.LastRegenerationRequestedAtUtc.HasValue)
        {
            var timeSinceLastRegeneration = DateTime.UtcNow - conversation.LastRegenerationRequestedAtUtc.Value;
            if (timeSinceLastRegeneration < ConversationRateLimitWindow)
            {
                var retryAfterSeconds = (int)(ConversationRateLimitWindow - timeSinceLastRegeneration).TotalSeconds;
                
                _logger.LogWarning(
                    LogEventIds.ConversationRateLimitHit,
                    "Conversation-level rate limit exceeded for {ConversationId}. Last regeneration: {LastRegeneration}, retry after {RetryAfter}s",
                    conversationId,
                    conversation.LastRegenerationRequestedAtUtc.Value,
                    retryAfterSeconds);
                
                return RegenerationGuardrailsResult.Rejected(
                    RejectionCode.ConversationRateLimitExceeded,
                    $"Please wait {retryAfterSeconds} seconds before requesting another regeneration for this conversation.",
                    new Dictionary<string, object>
                    {
                        { "RetryAfterSeconds", retryAfterSeconds },
                        { "LastRegenerationAt", conversation.LastRegenerationRequestedAtUtc.Value }
                    });
            }
        }

        // Check 3: User-level rate limit (count recent regeneration requests across all conversations)
        var userRecentRegenerations = await CountUserRecentRegenerationsAsync(userId, cancellationToken);
        if (userRecentRegenerations >= UserHourlyLimit)
        {
            _logger.LogWarning(
                LogEventIds.UserRateLimitHit,
                "User-level rate limit exceeded for user {UserId}. Recent regenerations: {Count}/{Limit}",
                userId,
                userRecentRegenerations,
                UserHourlyLimit);
            
            return RegenerationGuardrailsResult.Rejected(
                RejectionCode.UserRateLimitExceeded,
                $"You have reached the maximum of {UserHourlyLimit} regeneration requests per hour. Please try again later.",
                new Dictionary<string, object>
                {
                    { "UserRecentRegenerations", userRecentRegenerations },
                    { "HourlyLimit", UserHourlyLimit }
                });
        }

        // All checks passed
        _logger.LogInformation(
            LogEventIds.RegenerationAllowed,
            "Regeneration allowed for conversation {ConversationId} by user {UserId}",
            conversationId,
            userId);
        
        return RegenerationGuardrailsResult.Allowed();
    }

    /// <summary>
    /// Counts how many regeneration requests the user has made in the last hour
    /// by checking LastRegenerationRequestedAtUtc on all their conversations.
    /// </summary>
    private async Task<int> CountUserRecentRegenerationsAsync(
        Guid userId,
        CancellationToken cancellationToken)
    {
        var cutoffTime = DateTime.UtcNow - UserRateLimitWindow;
        
        // Get all user's conversations
        var conversations = await _conversationRepository.GetRecentAsync(
            userId,
            limit: int.MaxValue, // Get all conversations to count regenerations
            cancellationToken);
        
        // Count how many have LastRegenerationRequestedAtUtc within the window
        return conversations.Count(c => 
            c.LastRegenerationRequestedAtUtc.HasValue && 
            c.LastRegenerationRequestedAtUtc.Value >= cutoffTime);
    }
}
