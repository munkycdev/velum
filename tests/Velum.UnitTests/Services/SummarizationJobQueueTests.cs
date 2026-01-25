using Microsoft.Extensions.Logging;
using NSubstitute;
using Shouldly;
using Velum.Application.Interfaces;
using Velum.Domain.Entities;
using Velum.Infrastructure.Services;

namespace Velum.UnitTests.Services;

public class SummarizationJobQueueTests
{
    private readonly ISummarizationJobRepository _jobRepository;
    private readonly ILogger<SummarizationJobQueue> _logger;
    private readonly SummarizationJobQueue _queue;
    private readonly Guid _testConversationId = Guid.NewGuid();
    private readonly Guid _testUserId = Guid.NewGuid();

    public SummarizationJobQueueTests()
    {
        _jobRepository = Substitute.For<ISummarizationJobRepository>();
        _logger = Substitute.For<ILogger<SummarizationJobQueue>>();
        _queue = new SummarizationJobQueue(_jobRepository, _logger);
    }

    [Fact]
    public async Task EnqueueAsync_CreatesNewJob_WhenNoPendingJobExists()
    {
        // Arrange
        _jobRepository.GetPendingJobForConversationAsync(_testConversationId, Arg.Any<CancellationToken>())
            .Returns((SummarizationJob?)null);

        _jobRepository.CreateAsync(Arg.Any<SummarizationJob>(), Arg.Any<CancellationToken>())
            .Returns(callInfo => callInfo.Arg<SummarizationJob>());

        // Act
        var result = await _queue.EnqueueAsync(_testConversationId, _testUserId, "Test reason");

        // Assert
        result.ShouldNotBeNull();
        result.ConversationId.ShouldBe(_testConversationId);
        result.UserId.ShouldBe(_testUserId);
        result.Reason.ShouldBe("Test reason");
        result.Status.ShouldBe(SummarizationJobStatus.Pending);

        await _jobRepository.Received(1).CreateAsync(Arg.Any<SummarizationJob>(), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task EnqueueAsync_ReturnsExistingJob_WhenPendingJobExists()
    {
        // Arrange
        var existingJob = SummarizationJob.Create(_testConversationId, _testUserId, "Existing reason");

        _jobRepository.GetPendingJobForConversationAsync(_testConversationId, Arg.Any<CancellationToken>())
            .Returns(existingJob);

        // Act
        var result = await _queue.EnqueueAsync(_testConversationId, _testUserId, "New reason");

        // Assert
        result.ShouldBe(existingJob);
        result.Reason.ShouldBe("Existing reason"); // Original reason preserved

        await _jobRepository.DidNotReceive().CreateAsync(Arg.Any<SummarizationJob>(), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task EnqueueAsync_DoesNotCreateDuplicate_WhenCalledMultipleTimes()
    {
        // Arrange
        SummarizationJob? createdJob = null;

        _jobRepository.GetPendingJobForConversationAsync(_testConversationId, Arg.Any<CancellationToken>())
            .Returns(callInfo => createdJob);

        _jobRepository.CreateAsync(Arg.Any<SummarizationJob>(), Arg.Any<CancellationToken>())
            .Returns(callInfo =>
            {
                createdJob = callInfo.Arg<SummarizationJob>();
                return createdJob;
            });

        // Act - First call creates
        var result1 = await _queue.EnqueueAsync(_testConversationId, _testUserId, "First");

        // Simulate the job now existing in DB
        _jobRepository.GetPendingJobForConversationAsync(_testConversationId, Arg.Any<CancellationToken>())
            .Returns(createdJob);

        // Act - Second call returns existing
        var result2 = await _queue.EnqueueAsync(_testConversationId, _testUserId, "Second");

        // Assert
        result1.ShouldBe(result2);
        await _jobRepository.Received(1).CreateAsync(Arg.Any<SummarizationJob>(), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task EnqueueAsync_AllowsNewJob_AfterPreviousJobCompletes()
    {
        // Arrange
        var completedJob = SummarizationJob.Create(_testConversationId, _testUserId, "Completed");
        completedJob.MarkProcessing();
        completedJob.MarkCompleted();

        // No pending job exists (previous one completed)
        _jobRepository.GetPendingJobForConversationAsync(_testConversationId, Arg.Any<CancellationToken>())
            .Returns((SummarizationJob?)null);

        _jobRepository.CreateAsync(Arg.Any<SummarizationJob>(), Arg.Any<CancellationToken>())
            .Returns(callInfo => callInfo.Arg<SummarizationJob>());

        // Act
        var result = await _queue.EnqueueAsync(_testConversationId, _testUserId, "New job");

        // Assert
        result.ShouldNotBeNull();
        result.Reason.ShouldBe("New job");
        await _jobRepository.Received(1).CreateAsync(Arg.Any<SummarizationJob>(), Arg.Any<CancellationToken>());
    }
}
