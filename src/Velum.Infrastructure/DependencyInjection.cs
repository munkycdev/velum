using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Velum.Application.Interfaces;
using Velum.Infrastructure.Persistence;
using Velum.Infrastructure.Services;

namespace Velum.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructure(
        this IServiceCollection services,
        IConfiguration configuration,
        bool skipDbContext = false)
    {
        if (!skipDbContext)
        {
            // Register DbContext
            services.AddDbContext<VelumDbContext>(options =>
                options.UseSqlServer(
                    configuration.GetConnectionString("VelumDb"),
                    sqlOptions => sqlOptions.MigrationsAssembly(typeof(VelumDbContext).Assembly.FullName)));
        }

        // Register services
        services.AddScoped<IUserService, UserService>();

        return services;
    }
}
