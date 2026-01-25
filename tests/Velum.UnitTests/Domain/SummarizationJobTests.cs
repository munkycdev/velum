using Shouldly;
using Velum.Domain.Entities;

namespace Velum.UnitTests.Domain;

public class SummarizationJobTests
{
    [Fact]
    public void Create_WithValidInputs_CreatesJobWithCorrectProperties()
    {
        // Arrange
        var conversationId = Guid.NewGuid();
        var userId = Guid.NewGuid();
        var reason = "New messages added";

        // Act
        var job = SummarizationJob.Create(conversationId, userId, reason);

        // Assert
        job.JobId.ShouldNotBe(Guid.Empty);
        job.ConversationId.ShouldBe(conversationId);
        job.UserId.ShouldBe(userId);
        job.Reason.ShouldBe(reason);
        job.Status.ShouldBe(SummarizationJobStatus.Pending);
        job.RetryCount.ShouldBe(0);
        job.MaxRetries.ShouldBe(3);
        job.LastError.ShouldBeNull();
        job.CreatedAtUtc.ShouldBeInRange(DateTime.UtcNow.AddSeconds(-1), DateTime.UtcNow.AddSeconds(1));
        job.UpdatedAtUtc.ShouldBe(job.CreatedAtUtc);
        job.StartedAtUtc.ShouldBeNull();
        job.CompletedAtUtc.ShouldBeNull();
    }

    [Fact]
    public void MarkProcessing_WhenPending_TransitionsToProcessing()
    {
        // Arrange
        var job = SummarizationJob.Create(Guid.NewGuid(), Guid.NewGuid(), "Test");
        var beforeMark = DateTime.UtcNow;

        // Act
        job.MarkProcessing();

        // Assert
        job.Status.ShouldBe(SummarizationJobStatus.Processing);
        job.StartedAtUtc.ShouldNotBeNull();
        job.StartedAtUtc!.Value.ShouldBeInRange(beforeMark, DateTime.UtcNow.AddSeconds(1));
        job.UpdatedAtUtc.ShouldBeInRange(beforeMark, DateTime.UtcNow.AddSeconds(1));
    }

    [Fact]
    public void MarkCompleted_WhenProcessing_TransitionsToCompleted()
    {
        // Arrange
        var job = SummarizationJob.Create(Guid.NewGuid(), Guid.NewGuid(), "Test");
        job.MarkProcessing();
        var beforeComplete = DateTime.UtcNow;

        // Act
        job.MarkCompleted();

        // Assert
        job.Status.ShouldBe(SummarizationJobStatus.Completed);
        job.CompletedAtUtc.ShouldNotBeNull();
        job.CompletedAtUtc!.Value.ShouldBeInRange(beforeComplete, DateTime.UtcNow.AddSeconds(1));
    }

    [Fact]
    public void RecordFailure_WhenRetriesRemaining_ReturnsToPending()
    {
        // Arrange
        var job = SummarizationJob.Create(Guid.NewGuid(), Guid.NewGuid(), "Test");
        job.MarkProcessing();

        // Act
        job.RecordFailure("Something went wrong");

        // Assert
        job.Status.ShouldBe(SummarizationJobStatus.Pending);
        job.RetryCount.ShouldBe(1);
        job.LastError.ShouldBe("Something went wrong");
        job.StartedAtUtc.ShouldBeNull(); // Reset for retry
        job.CompletedAtUtc.ShouldBeNull();
        job.CanRetry.ShouldBeTrue();
    }

    [Fact]
    public void RecordFailure_WhenRetriesExhausted_TransitionsToFailed()
    {
        // Arrange
        var job = SummarizationJob.Create(Guid.NewGuid(), Guid.NewGuid(), "Test");
        
        // Exhaust retries
        for (int i = 0; i < 3; i++)
        {
            job.MarkProcessing();
            job.RecordFailure($"Failure {i + 1}");
        }

        // Assert
        job.Status.ShouldBe(SummarizationJobStatus.Failed);
        job.RetryCount.ShouldBe(3);
        job.LastError.ShouldBe("Failure 3");
        job.CompletedAtUtc.ShouldNotBeNull();
        job.CanRetry.ShouldBeFalse();
    }

    [Fact]
    public void CanRetry_WhenCompleted_ReturnsFalse()
    {
        // Arrange
        var job = SummarizationJob.Create(Guid.NewGuid(), Guid.NewGuid(), "Test");
        job.MarkProcessing();
        job.MarkCompleted();

        // Assert
        job.CanRetry.ShouldBeFalse();
    }

    [Fact]
    public void CanRetry_WhenPendingWithRetriesRemaining_ReturnsTrue()
    {
        // Arrange
        var job = SummarizationJob.Create(Guid.NewGuid(), Guid.NewGuid(), "Test");

        // Assert
        job.CanRetry.ShouldBeTrue();
    }
    
    [Fact]
    public void MarkCompleted_WhenStartedAtUtcIsSet_CalculatesProcessingDuration()
    {
        // Arrange
        var job = SummarizationJob.Create(Guid.NewGuid(), Guid.NewGuid(), "Test");
        job.MarkProcessing();
        
        // Simulate processing time
        Thread.Sleep(50);

        // Act
        job.MarkCompleted();

        // Assert
        job.ProcessingDurationMs.ShouldNotBeNull();
        job.ProcessingDurationMs!.Value.ShouldBeGreaterThanOrEqualTo(50);
        job.ProcessingDurationMs!.Value.ShouldBeLessThan(500); // Reasonable upper bound
    }
    
    [Fact]
    public void MarkCompleted_WhenStartedAtUtcIsNull_DoesNotSetProcessingDuration()
    {
        // Arrange
        var job = SummarizationJob.Create(Guid.NewGuid(), Guid.NewGuid(), "Test");
        // Don't call MarkProcessing, so StartedAtUtc remains null

        // Act
        job.MarkCompleted();

        // Assert
        job.ProcessingDurationMs.ShouldBeNull();
    }
    
    [Fact]
    public void RecordFailure_WhenRetriesExhausted_CalculatesProcessingDuration()
    {
        // Arrange
        var job = SummarizationJob.Create(Guid.NewGuid(), Guid.NewGuid(), "Test");
        job.MaxRetries = 1; // Set to 1 for quick exhaustion
        
        job.MarkProcessing();
        Thread.Sleep(50);

        // Act
        job.RecordFailure("Final failure");

        // Assert
        job.Status.ShouldBe(SummarizationJobStatus.Failed);
        job.ProcessingDurationMs.ShouldNotBeNull();
        job.ProcessingDurationMs!.Value.ShouldBeGreaterThanOrEqualTo(50);
    }
    
    [Fact]
    public void RecordFailure_WhenRetriesRemaining_DoesNotSetProcessingDuration()
    {
        // Arrange
        var job = SummarizationJob.Create(Guid.NewGuid(), Guid.NewGuid(), "Test");
        job.MarkProcessing();
        Thread.Sleep(50);

        // Act
        job.RecordFailure("Temporary failure");

        // Assert
        job.Status.ShouldBe(SummarizationJobStatus.Pending);
        job.ProcessingDurationMs.ShouldBeNull(); // Not finalized yet
    }
}
