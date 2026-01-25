using Microsoft.Extensions.DependencyInjection;
using Shouldly;
using Velum.Application.DTOs;
using Velum.Application.Interfaces;
using Velum.Domain.Entities;
using Velum.Infrastructure.Persistence;

namespace Velum.IntegrationTests.Services;

public class RegenerationGuardrailsIntegrationTests : IClassFixture<VelumWebApplicationFactory>
{
    private readonly VelumWebApplicationFactory _factory;
    private readonly IServiceScope _scope;
    private readonly IRegenerationGuardrails _guardrails;
    private readonly IConversationRepository _conversationRepo;
    private readonly ISummarizationJobRepository _jobRepo;
    private readonly VelumDbContext _dbContext;
    private readonly Guid _userId;

    public RegenerationGuardrailsIntegrationTests(VelumWebApplicationFactory factory)
    {
        _factory = factory;
        _scope = _factory.Services.CreateScope();
        _guardrails = _scope.ServiceProvider.GetRequiredService<IRegenerationGuardrails>();
        _conversationRepo = _scope.ServiceProvider.GetRequiredService<IConversationRepository>();
        _jobRepo = _scope.ServiceProvider.GetRequiredService<ISummarizationJobRepository>();
        _dbContext = _scope.ServiceProvider.GetRequiredService<VelumDbContext>();
        _userId = Guid.NewGuid();
    }

    [Fact]
    public async Task CheckRegenerationAllowed_WithNoPriorRegeneration_ReturnsAllowed()
    {
        // Arrange
        var conversation = await CreateConversationAsync(_userId, "Test Conversation");

        // Act
        var result = await _guardrails.CheckRegenerationAllowedAsync(conversation.ConversationId, _userId);

        // Assert
        result.IsAllowed.ShouldBeTrue();
    }

    [Fact]
    public async Task CheckRegenerationAllowed_WithPendingJob_ReturnsJobAlreadyPending()
    {
        // Arrange
        var conversation = await CreateConversationAsync(_userId, "Test Conversation");
        var job = SummarizationJob.Create(conversation.ConversationId, _userId, "Test");
        await _jobRepo.CreateAsync(job);

        // Act
        var result = await _guardrails.CheckRegenerationAllowedAsync(conversation.ConversationId, _userId);

        // Assert
        result.IsAllowed.ShouldBeFalse();
        result.Code.ShouldBe(RejectionCode.JobAlreadyPending);
        result.Metadata!["ExistingJobId"].ShouldBe(job.JobId);
    }

    private async Task<Conversation> CreateConversationAsync(Guid userId, string title)
    {
        return await _conversationRepo.CreateAsync(userId, title);
    }
}
