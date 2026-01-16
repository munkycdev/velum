using Microsoft.Extensions.DependencyInjection;
using Velum.Application.Services;

namespace Velum.Application;

public static class DependencyInjection
{
    public static IServiceCollection AddApplication(this IServiceCollection services)
    {
        // Register UserContext as scoped (per-request)
        services.AddScoped<UserContext>();
        
        return services;
    }
}
