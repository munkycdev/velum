using Shouldly;
using Velum.Infrastructure.Logging;

namespace Velum.UnitTests.Infrastructure;

public class LogEventIdsTests
{
    [Fact]
    public void LogEventIds_AreUnique()
    {
        // Arrange - Get all event IDs via reflection
        var eventIdType = typeof(LogEventIds);
        var eventIdFields = eventIdType.GetFields()
            .Where(f => f.FieldType == typeof(Microsoft.Extensions.Logging.EventId))
            .ToList();

        // Act - Extract all event ID values
        var eventIds = eventIdFields
            .Select(f => ((Microsoft.Extensions.Logging.EventId)f.GetValue(null)!).Id)
            .ToList();

        // Assert - All IDs should be unique
        eventIds.Distinct().Count().ShouldBe(eventIds.Count);
    }

    [Fact]
    public void LogEventIds_AreInExpectedRanges()
    {
        // Assert - Job processing events (5000-5099)
        LogEventIds.JobClaimed.Id.ShouldBeInRange(5000, 5099);
        LogEventIds.JobCompleted.Id.ShouldBeInRange(5000, 5099);
        LogEventIds.JobFailed.Id.ShouldBeInRange(5000, 5099);
        LogEventIds.JobRetrying.Id.ShouldBeInRange(5000, 5099);
        LogEventIds.JobPermanentFailure.Id.ShouldBeInRange(5000, 5099);
        LogEventIds.StaleJobReclaimed.Id.ShouldBeInRange(5000, 5099);
        LogEventIds.NoJobsAvailable.Id.ShouldBeInRange(5000, 5099);

        // Assert - Summarization events (5100-5199)
        LogEventIds.SummaryGenerationStarted.Id.ShouldBeInRange(5100, 5199);
        LogEventIds.SummaryGenerationCompleted.Id.ShouldBeInRange(5100, 5199);
        LogEventIds.SummaryPersisted.Id.ShouldBeInRange(5100, 5199);
        LogEventIds.SummaryInvalidated.Id.ShouldBeInRange(5100, 5199);
        LogEventIds.MessageSelectionCompleted.Id.ShouldBeInRange(5100, 5199);

        // Assert - Rate limiting events (5200-5299)
        LogEventIds.RegenerationAllowed.Id.ShouldBeInRange(5200, 5299);
        LogEventIds.RegenerationRejected.Id.ShouldBeInRange(5200, 5299);
        LogEventIds.ConversationRateLimitHit.Id.ShouldBeInRange(5200, 5299);
        LogEventIds.UserRateLimitHit.Id.ShouldBeInRange(5200, 5299);
        LogEventIds.DuplicateJobDetected.Id.ShouldBeInRange(5200, 5299);
    }

    [Fact]
    public void LogEventIds_HaveDescriptiveNames()
    {
        // Assert - Event names should match their field names
        LogEventIds.JobClaimed.Name.ShouldBe("JobClaimed");
        LogEventIds.JobCompleted.Name.ShouldBe("JobCompleted");
        LogEventIds.SummaryGenerationStarted.Name.ShouldBe("SummaryGenerationStarted");
        LogEventIds.RegenerationAllowed.Name.ShouldBe("RegenerationAllowed");
        LogEventIds.ConversationRateLimitHit.Name.ShouldBe("ConversationRateLimitHit");
    }
}
