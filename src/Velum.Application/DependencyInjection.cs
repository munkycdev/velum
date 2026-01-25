using Microsoft.Extensions.DependencyInjection;
using Velum.Application.Interfaces;
using Velum.Application.Services;
using Velum.Application.Services.MessageSelection;

namespace Velum.Application;

public static class DependencyInjection
{
    public static IServiceCollection AddApplication(this IServiceCollection services)
    {
        // Register UserContext as scoped (per-request)
        services.AddScoped<UserContext>();
        
        // Register message selection strategy as scoped (requires repository access)
        services.AddScoped<IMessageSelectionStrategy, AllMessagesStrategy>();
        
        return services;
    }
}
