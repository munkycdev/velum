using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using NSubstitute;
using Shouldly;
using Velum.Domain.Entities;
using Velum.Infrastructure.Persistence;
using Velum.Infrastructure.Repositories;

namespace Velum.UnitTests.Repositories;

public class SummarizationJobRepositoryTests : IDisposable
{
    private readonly VelumDbContext _context;
    private readonly SummarizationJobRepository _repository;
    private readonly ILogger<SummarizationJobRepository> _logger;
    private readonly Guid _testUserId = Guid.NewGuid();
    private readonly Guid _testConversationId;

    public SummarizationJobRepositoryTests()
    {
        var options = new DbContextOptionsBuilder<VelumDbContext>()
            .UseInMemoryDatabase(databaseName: $"TestDb_{Guid.NewGuid()}")
            .Options;

        _context = new VelumDbContext(options);
        _logger = Substitute.For<ILogger<SummarizationJobRepository>>();
        _repository = new SummarizationJobRepository(_context, _logger);

        // Create test user and conversation
        var user = new User
        {
            UserId = _testUserId,
            ExternalSubject = "test-subject",
            CreatedAt = DateTime.UtcNow
        };
        _context.Users.Add(user);

        var conversation = Conversation.Create(_testUserId, "Test Conversation");
        _testConversationId = conversation.ConversationId;
        _context.Conversations.Add(conversation);
        _context.SaveChanges();
    }

    [Fact]
    public async Task CreateAsync_PersistsJob()
    {
        // Arrange
        var job = SummarizationJob.Create(_testConversationId, _testUserId, "Test reason");

        // Act
        var created = await _repository.CreateAsync(job);

        // Assert
        created.ShouldNotBeNull();
        var fromDb = await _context.SummarizationJobs.FindAsync(job.JobId);
        fromDb.ShouldNotBeNull();
        fromDb.Reason.ShouldBe("Test reason");
    }

    [Fact]
    public async Task GetByIdAsync_ReturnsJob_WhenExists()
    {
        // Arrange
        var job = SummarizationJob.Create(_testConversationId, _testUserId, "Test");
        await _repository.CreateAsync(job);

        // Act
        var result = await _repository.GetByIdAsync(job.JobId);

        // Assert
        result.ShouldNotBeNull();
        result.JobId.ShouldBe(job.JobId);
    }

    [Fact]
    public async Task GetByIdAsync_ReturnsNull_WhenNotExists()
    {
        // Act
        var result = await _repository.GetByIdAsync(Guid.NewGuid());

        // Assert
        result.ShouldBeNull();
    }

    [Fact]
    public async Task GetPendingJobForConversationAsync_ReturnsPendingJob()
    {
        // Arrange
        var job = SummarizationJob.Create(_testConversationId, _testUserId, "Test");
        await _repository.CreateAsync(job);

        // Act
        var result = await _repository.GetPendingJobForConversationAsync(_testConversationId);

        // Assert
        result.ShouldNotBeNull();
        result.JobId.ShouldBe(job.JobId);
    }

    [Fact]
    public async Task GetPendingJobForConversationAsync_ReturnsNull_WhenNoJobExists()
    {
        // Act
        var result = await _repository.GetPendingJobForConversationAsync(_testConversationId);

        // Assert
        result.ShouldBeNull();
    }

    [Fact]
    public async Task GetPendingJobForConversationAsync_ReturnsNull_WhenJobIsProcessing()
    {
        // Arrange
        var job = SummarizationJob.Create(_testConversationId, _testUserId, "Test");
        job.MarkProcessing();
        await _repository.CreateAsync(job);

        // Act
        var result = await _repository.GetPendingJobForConversationAsync(_testConversationId);

        // Assert
        result.ShouldBeNull();
    }

    [Fact]
    public async Task ClaimNextPendingJobAsync_ClaimsOldestPendingJob()
    {
        // Arrange
        var job1 = SummarizationJob.Create(_testConversationId, _testUserId, "First");
        await _repository.CreateAsync(job1);
        await Task.Delay(10); // Ensure different timestamps

        var job2 = SummarizationJob.Create(_testConversationId, _testUserId, "Second");
        await _repository.CreateAsync(job2);

        // Act
        var claimed = await _repository.ClaimNextPendingJobAsync();

        // Assert
        claimed.ShouldNotBeNull();
        claimed.JobId.ShouldBe(job1.JobId);
        claimed.Status.ShouldBe(SummarizationJobStatus.Processing);
    }

    [Fact]
    public async Task ClaimNextPendingJobAsync_ReturnsNull_WhenNoPendingJobs()
    {
        // Act
        var result = await _repository.ClaimNextPendingJobAsync();

        // Assert
        result.ShouldBeNull();
    }

    [Fact]
    public async Task UpdateAsync_PersistsChanges()
    {
        // Arrange
        var job = SummarizationJob.Create(_testConversationId, _testUserId, "Test");
        await _repository.CreateAsync(job);

        // Act
        job.MarkProcessing();
        job.MarkCompleted();
        await _repository.UpdateAsync(job);

        // Assert
        var fromDb = await _context.SummarizationJobs.FindAsync(job.JobId);
        fromDb!.Status.ShouldBe(SummarizationJobStatus.Completed);
    }

    [Fact]
    public async Task ReclaimStaleJobsAsync_ReclaimsStaleProcessingJobs()
    {
        // Arrange
        var job = SummarizationJob.Create(_testConversationId, _testUserId, "Test");
        job.MarkProcessing();
        // Simulate stale job by backdating UpdatedAtUtc
        job.GetType().GetProperty("UpdatedAtUtc")!.SetValue(job, DateTime.UtcNow.AddMinutes(-10));
        await _repository.CreateAsync(job);

        // Act
        var reclaimed = await _repository.ReclaimStaleJobsAsync(DateTime.UtcNow.AddMinutes(-5));

        // Assert
        reclaimed.ShouldBe(1);
        var fromDb = await _context.SummarizationJobs.FindAsync(job.JobId);
        fromDb!.Status.ShouldBe(SummarizationJobStatus.Pending);
        fromDb.RetryCount.ShouldBe(1);
    }

    [Fact]
    public async Task DeleteOldCompletedJobsAsync_DeletesOldCompletedJobs()
    {
        // Arrange
        var job = SummarizationJob.Create(_testConversationId, _testUserId, "Test");
        job.MarkProcessing();
        job.MarkCompleted();
        // Simulate old job
        job.GetType().GetProperty("CompletedAtUtc")!.SetValue(job, DateTime.UtcNow.AddDays(-10));
        await _repository.CreateAsync(job);

        // Act
        var deleted = await _repository.DeleteOldCompletedJobsAsync(DateTime.UtcNow.AddDays(-7));

        // Assert
        deleted.ShouldBe(1);
        var fromDb = await _context.SummarizationJobs.FindAsync(job.JobId);
        fromDb.ShouldBeNull();
    }

    public void Dispose()
    {
        _context.Dispose();
        GC.SuppressFinalize(this);
    }
}
