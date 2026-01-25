using Microsoft.Extensions.Logging;
using NSubstitute;
using Shouldly;
using Velum.Application.DTOs;
using Velum.Application.Interfaces;
using Velum.Domain.Entities;
using Velum.Infrastructure.Services;

namespace Velum.UnitTests.Services;

public class RegenerationGuardrailsTests
{
    private readonly IConversationRepository _mockConversationRepo;
    private readonly ISummarizationJobRepository _mockJobRepo;
    private readonly ILogger<RegenerationGuardrails> _mockLogger;
    private readonly RegenerationGuardrails _guardrails;

    public RegenerationGuardrailsTests()
    {
        _mockConversationRepo = Substitute.For<IConversationRepository>();
        _mockJobRepo = Substitute.For<ISummarizationJobRepository>();
        _mockLogger = Substitute.For<ILogger<RegenerationGuardrails>>();
        _guardrails = new RegenerationGuardrails(_mockConversationRepo, _mockJobRepo, _mockLogger);
    }

    [Fact]
    public async Task CheckRegenerationAllowed_WhenNoConstraintsViolated_ReturnsAllowed()
    {
        // Arrange
        var userId = Guid.NewGuid();
        var conversationId = Guid.NewGuid();
        var conversation = CreateConversation(userId, conversationId);

        _mockJobRepo.GetPendingJobForConversationAsync(conversationId, Arg.Any<CancellationToken>())
            .Returns((SummarizationJob?)null);
        _mockConversationRepo.GetByIdAsync(userId, conversationId, Arg.Any<CancellationToken>())
            .Returns(conversation);
        _mockConversationRepo.GetRecentAsync(userId, int.MaxValue, Arg.Any<CancellationToken>())
            .Returns(new List<Conversation> { conversation });

        // Act
        var result = await _guardrails.CheckRegenerationAllowedAsync(conversationId, userId);

        // Assert
        result.IsAllowed.ShouldBeTrue();
        result.RejectionReason.ShouldBeNull();
        result.Code.ShouldBeNull();
    }

    [Fact]
    public async Task CheckRegenerationAllowed_WhenPendingJobExists_ReturnsJobAlreadyPending()
    {
        // Arrange
        var userId = Guid.NewGuid();
        var conversationId = Guid.NewGuid();
        var existingJob = SummarizationJob.Create(conversationId, userId, "Test");

        _mockJobRepo.GetPendingJobForConversationAsync(conversationId, Arg.Any<CancellationToken>())
            .Returns(existingJob);

        // Act
        var result = await _guardrails.CheckRegenerationAllowedAsync(conversationId, userId);

        // Assert
        result.IsAllowed.ShouldBeFalse();
        result.Code.ShouldBe(RejectionCode.JobAlreadyPending);
        result.RejectionReason.ShouldNotBeNull();
        result.RejectionReason!.ShouldContain("already pending");
        result.Metadata.ShouldNotBeNull();
        result.Metadata!.ShouldContainKey("ExistingJobId");
        result.Metadata!["ExistingJobId"].ShouldBe(existingJob.JobId);
    }

    [Fact]
    public async Task CheckRegenerationAllowed_WhenProcessingJobExists_ReturnsJobAlreadyPending()
    {
        // Arrange
        var userId = Guid.NewGuid();
        var conversationId = Guid.NewGuid();
        var existingJob = SummarizationJob.Create(conversationId, userId, "Test");
        existingJob.MarkProcessing();

        _mockJobRepo.GetPendingJobForConversationAsync(conversationId, Arg.Any<CancellationToken>())
            .Returns(existingJob);

        // Act
        var result = await _guardrails.CheckRegenerationAllowedAsync(conversationId, userId);

        // Assert
        result.IsAllowed.ShouldBeFalse();
        result.Code.ShouldBe(RejectionCode.JobAlreadyPending);
        result.RejectionReason.ShouldNotBeNull();
        result.RejectionReason!.ShouldContain("already processing");
    }

    [Fact]
    public async Task CheckRegenerationAllowed_WhenConversationRateLimitExceeded_ReturnsConversationRateLimitExceeded()
    {
        // Arrange
        var userId = Guid.NewGuid();
        var conversationId = Guid.NewGuid();
        var conversation = CreateConversation(userId, conversationId);
        conversation.LastRegenerationRequestedAtUtc = DateTime.UtcNow.AddSeconds(-30); // 30 seconds ago (< 60 second limit)

        _mockJobRepo.GetPendingJobForConversationAsync(conversationId, Arg.Any<CancellationToken>())
            .Returns((SummarizationJob?)null);
        _mockConversationRepo.GetByIdAsync(userId, conversationId, Arg.Any<CancellationToken>())
            .Returns(conversation);

        // Act
        var result = await _guardrails.CheckRegenerationAllowedAsync(conversationId, userId);

        // Assert
        result.IsAllowed.ShouldBeFalse();
        result.Code.ShouldBe(RejectionCode.ConversationRateLimitExceeded);
        result.RejectionReason.ShouldNotBeNull();
        result.RejectionReason!.ShouldContain("wait");
        result.Metadata.ShouldNotBeNull();
        result.Metadata!.ShouldContainKey("RetryAfterSeconds");
        ((int)result.Metadata!["RetryAfterSeconds"]).ShouldBeGreaterThan(0);
    }

    [Fact]
    public async Task CheckRegenerationAllowed_WhenConversationRateLimitExpired_ReturnsAllowed()
    {
        // Arrange
        var userId = Guid.NewGuid();
        var conversationId = Guid.NewGuid();
        var conversation = CreateConversation(userId, conversationId);
        conversation.LastRegenerationRequestedAtUtc = DateTime.UtcNow.AddSeconds(-61); // 61 seconds ago (> 60 second limit)

        _mockJobRepo.GetPendingJobForConversationAsync(conversationId, Arg.Any<CancellationToken>())
            .Returns((SummarizationJob?)null);
        _mockConversationRepo.GetByIdAsync(userId, conversationId, Arg.Any<CancellationToken>())
            .Returns(conversation);
        _mockConversationRepo.GetRecentAsync(userId, int.MaxValue, Arg.Any<CancellationToken>())
            .Returns(new List<Conversation> { conversation });

        // Act
        var result = await _guardrails.CheckRegenerationAllowedAsync(conversationId, userId);

        // Assert
        result.IsAllowed.ShouldBeTrue();
    }

    [Fact]
    public async Task CheckRegenerationAllowed_WhenUserRateLimitExceeded_ReturnsUserRateLimitExceeded()
    {
        // Arrange
        var userId = Guid.NewGuid();
        var conversationId = Guid.NewGuid();
        var conversation = CreateConversation(userId, conversationId);
        
        // Create 10 conversations, all regenerated recently
        var conversations = Enumerable.Range(0, 10).Select(i =>
        {
            var c = CreateConversation(userId, Guid.NewGuid());
            c.LastRegenerationRequestedAtUtc = DateTime.UtcNow.AddMinutes(-30);
            return c;
        }).ToList();

        _mockJobRepo.GetPendingJobForConversationAsync(conversationId, Arg.Any<CancellationToken>())
            .Returns((SummarizationJob?)null);
        _mockConversationRepo.GetByIdAsync(userId, conversationId, Arg.Any<CancellationToken>())
            .Returns(conversation);
        _mockConversationRepo.GetRecentAsync(userId, int.MaxValue, Arg.Any<CancellationToken>())
            .Returns(conversations);

        // Act
        var result = await _guardrails.CheckRegenerationAllowedAsync(conversationId, userId);

        // Assert
        result.IsAllowed.ShouldBeFalse();
        result.Code.ShouldBe(RejectionCode.UserRateLimitExceeded);
        result.RejectionReason.ShouldNotBeNull();
        result.RejectionReason!.ShouldContain("10 regeneration requests per hour");
        result.Metadata.ShouldNotBeNull();
        result.Metadata!.ShouldContainKey("UserRecentRegenerations");
        result.Metadata!["UserRecentRegenerations"].ShouldBe(10);
    }

    [Fact]
    public async Task CheckRegenerationAllowed_WhenUserHas9RecentRegenerations_ReturnsAllowed()
    {
        // Arrange
        var userId = Guid.NewGuid();
        var conversationId = Guid.NewGuid();
        var conversation = CreateConversation(userId, conversationId);
        
        // Create 9 conversations, all regenerated recently (under the limit of 10)
        var conversations = Enumerable.Range(0, 9).Select(i =>
        {
            var c = CreateConversation(userId, Guid.NewGuid());
            c.LastRegenerationRequestedAtUtc = DateTime.UtcNow.AddMinutes(-30);
            return c;
        }).ToList();
        conversations.Add(conversation); // Add the current conversation

        _mockJobRepo.GetPendingJobForConversationAsync(conversationId, Arg.Any<CancellationToken>())
            .Returns((SummarizationJob?)null);
        _mockConversationRepo.GetByIdAsync(userId, conversationId, Arg.Any<CancellationToken>())
            .Returns(conversation);
        _mockConversationRepo.GetRecentAsync(userId, int.MaxValue, Arg.Any<CancellationToken>())
            .Returns(conversations);

        // Act
        var result = await _guardrails.CheckRegenerationAllowedAsync(conversationId, userId);

        // Assert
        result.IsAllowed.ShouldBeTrue();
    }

    [Fact]
    public async Task CheckRegenerationAllowed_WhenUserHasOldRegenerations_DoesNotCountThem()
    {
        // Arrange
        var userId = Guid.NewGuid();
        var conversationId = Guid.NewGuid();
        var conversation = CreateConversation(userId, conversationId);
        
        // Create 15 conversations, but only 5 regenerated within last hour
        var conversations = new List<Conversation>();
        for (int i = 0; i < 10; i++)
        {
            var c = CreateConversation(userId, Guid.NewGuid());
            c.LastRegenerationRequestedAtUtc = DateTime.UtcNow.AddHours(-2); // 2 hours ago (outside window)
            conversations.Add(c);
        }
        for (int i = 0; i < 5; i++)
        {
            var c = CreateConversation(userId, Guid.NewGuid());
            c.LastRegenerationRequestedAtUtc = DateTime.UtcNow.AddMinutes(-30); // 30 minutes ago (inside window)
            conversations.Add(c);
        }
        conversations.Add(conversation);

        _mockJobRepo.GetPendingJobForConversationAsync(conversationId, Arg.Any<CancellationToken>())
            .Returns((SummarizationJob?)null);
        _mockConversationRepo.GetByIdAsync(userId, conversationId, Arg.Any<CancellationToken>())
            .Returns(conversation);
        _mockConversationRepo.GetRecentAsync(userId, int.MaxValue, Arg.Any<CancellationToken>())
            .Returns(conversations);

        // Act
        var result = await _guardrails.CheckRegenerationAllowedAsync(conversationId, userId);

        // Assert
        result.IsAllowed.ShouldBeTrue(); // Only 5 recent regenerations, under limit of 10
    }

    private static Conversation CreateConversation(Guid userId, Guid conversationId)
    {
        return new Conversation
        {
            ConversationId = conversationId,
            UserId = userId,
            Title = "Test Conversation",
            CreatedAt = DateTime.UtcNow.AddDays(-1),
            UpdatedAt = DateTime.UtcNow
        };
    }
}
