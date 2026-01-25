using Microsoft.Extensions.DependencyInjection;
using Shouldly;
using Velum.Application.Interfaces;
using Velum.Domain.Entities;
using Velum.Infrastructure.Persistence;

namespace Velum.IntegrationTests.Persistence;

public class SummarizationMetadataTests : IClassFixture<VelumWebApplicationFactory>, IDisposable
{
    private readonly VelumWebApplicationFactory _factory;
    private readonly IServiceScope _scope;
    private readonly ISummaryRepository _summaryRepo;
    private readonly ISummarizationJobRepository _jobRepo;
    private readonly IConversationRepository _conversationRepo;
#pragma warning disable CA2213 // DbContext is owned by scope and disposed with it
    private readonly VelumDbContext _dbContext;
#pragma warning restore CA2213
    private readonly Guid _userId;

    public SummarizationMetadataTests(VelumWebApplicationFactory factory)
    {
        _factory = factory;
        _scope = _factory.Services.CreateScope();
        _summaryRepo = _scope.ServiceProvider.GetRequiredService<ISummaryRepository>();
        _jobRepo = _scope.ServiceProvider.GetRequiredService<ISummarizationJobRepository>();
        _conversationRepo = _scope.ServiceProvider.GetRequiredService<IConversationRepository>();
        _dbContext = _scope.ServiceProvider.GetRequiredService<VelumDbContext>();
        _userId = Guid.NewGuid();
    }

    [Fact]
    public async Task CreateSummaryAsync_WithJobId_StoresJobReference()
    {
        // Arrange
        var conversation = await _conversationRepo.CreateAsync(_userId, "Test Conversation");
        var job = SummarizationJob.Create(conversation.ConversationId, _userId, "Test");
        await _jobRepo.CreateAsync(job);

        // Act
        var summary = await _summaryRepo.CreateSummaryAsync(
            conversation.ConversationId,
            _userId,
            "Summary content",
            "test-model",
            new[] { Guid.NewGuid() },
            job.JobId);

        // Assert
        summary.SummarizationJobId.ShouldBe(job.JobId);

        // Verify it persisted
        var retrieved = await _summaryRepo.GetCurrentSummaryAsync(conversation.ConversationId, _userId);
        retrieved.ShouldNotBeNull();
        retrieved!.SummarizationJobId.ShouldBe(job.JobId);
    }

    [Fact]
    public async Task SummarizationJob_WhenCompleted_StoresProcessingDuration()
    {
        // Arrange
        var conversation = await _conversationRepo.CreateAsync(_userId, "Test Conversation");
        var job = SummarizationJob.Create(conversation.ConversationId, _userId, "Test");
        await _jobRepo.CreateAsync(job);

        job.MarkProcessing();
        await _jobRepo.UpdateAsync(job);

        Thread.Sleep(50); // Simulate processing time

        // Act
        job.MarkCompleted();
        await _jobRepo.UpdateAsync(job);

        // Assert
        var retrieved = await _jobRepo.GetByIdAsync(job.JobId);
        retrieved.ShouldNotBeNull();
        retrieved!.ProcessingDurationMs.ShouldNotBeNull();
        retrieved.ProcessingDurationMs!.Value.ShouldBeGreaterThanOrEqualTo(50);
    }

    [Fact]
    public async Task Conversation_RecordRegenerationRequest_PersistsTimestamp()
    {
        // Arrange
        var conversation = await _conversationRepo.CreateAsync(_userId, "Test Conversation");

        // Act
        _dbContext.Conversations.Attach(conversation);
        conversation.RecordRegenerationRequest();
        await _dbContext.SaveChangesAsync();

        // Assert
        var retrieved = await _conversationRepo.GetByIdAsync(conversation.ConversationId, _userId);
        retrieved.ShouldNotBeNull();
        retrieved!.LastRegenerationRequestedAtUtc.ShouldNotBeNull();
        retrieved.LastRegenerationRequestedAtUtc!.Value.ShouldBeInRange(
            DateTime.UtcNow.AddSeconds(-5),
            DateTime.UtcNow.AddSeconds(1));
    }

    public void Dispose()
    {
        _scope?.Dispose();
        GC.SuppressFinalize(this);
    }
}
