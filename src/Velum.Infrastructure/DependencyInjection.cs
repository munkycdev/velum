using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Velum.Application.Interfaces;
using Velum.Domain.Events;
using Velum.Infrastructure.Persistence;
using Velum.Infrastructure.Repositories;
using Velum.Infrastructure.Services;
using Velum.Infrastructure.Services.EventHandlers;

namespace Velum.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructure(
        this IServiceCollection services,
        IConfiguration configuration,
        bool skipDbContext = false,
        bool skipBackgroundJobs = false)
    {
        if (!skipDbContext)
        {
            // Register DbContext
            services.AddDbContext<VelumDbContext>(options =>
                options.UseSqlServer(
                    configuration.GetConnectionString("VelumDb"),
                    sqlOptions => sqlOptions.MigrationsAssembly(typeof(VelumDbContext).Assembly.FullName)));
        }

        // Register domain event dispatcher and handlers
        services.AddScoped<IDomainEventDispatcher, DomainEventDispatcher>();
        services.AddScoped<IDomainEventHandler<MessageAppendedEvent>, MessageAppendedEventHandler>();
        services.AddScoped<IDomainEventHandler<ConversationCreatedEvent>, ConversationCreatedEventHandler>();

        // Register repositories
        services.AddScoped<IConversationRepository, ConversationRepository>();
        services.AddScoped<ISummaryRepository, SummaryRepository>();
        services.AddScoped<ISummarizationJobRepository, SummarizationJobRepository>();

        // Register services
        services.AddScoped<IUserService, UserService>();
        services.AddScoped<IConversationService, ConversationService>();
        services.AddSingleton<ConversationServiceOptions>();

        // Register stub AI service (replace with real implementation later)
        services.AddScoped<IAIService, StubAIService>();

        // Register summarization services
        services.AddScoped<ISummarizationService, SummarizationService>();
        services.AddScoped<ISummarizationJobQueue, SummarizationJobQueue>();
        services.AddScoped<ISummarizationJobHandler, SummarizationJobHandler>();
        services.AddScoped<IRegenerationGuardrails, RegenerationGuardrails>();

        // Register background job service
        if (!skipBackgroundJobs)
        {
            services.Configure<BackgroundJobOptions>(configuration.GetSection("BackgroundJobs"));
            services.AddHostedService<BackgroundJobService>();
        }

        return services;
    }
}
