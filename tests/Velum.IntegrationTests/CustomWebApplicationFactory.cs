using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Velum.Infrastructure.Persistence;
using Velum.IntegrationTests.Helpers;

namespace Velum.IntegrationTests;

public class CustomWebApplicationFactory : WebApplicationFactory<Program>
{
    private readonly string _databaseName = $"VelumTestDb_{Guid.NewGuid()}";

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");

        builder.ConfigureAppConfiguration((context, config) =>
        {
            config.AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Auth0:Domain"] = "test.auth0.com",
                ["Auth0:ClientId"] = "test-client-id",
                ["Auth0:ClientSecret"] = "test-client-secret"
            });
        });

        builder.ConfigureServices(services =>
        {
            // Remove existing DbContext registrations - all of them
            var descriptorsToRemove = services
                .Where(d => d.ServiceType == typeof(DbContextOptions<VelumDbContext>) ||
                           d.ServiceType == typeof(VelumDbContext) ||
                           d.ServiceType == typeof(DbContextOptions))
                .ToList();
                
            foreach (var descriptor in descriptorsToRemove)
            {
                services.Remove(descriptor);
            }

            // Add in-memory database with consistent name for this factory instance
            services.AddDbContext<VelumDbContext>(options =>
            {
                options.UseInMemoryDatabase(_databaseName);
            });

            // Replace authentication with test handler
            services.AddAuthentication(options =>
            {
                options.DefaultScheme = TestAuthHandler.SchemeName;
                options.DefaultAuthenticateScheme = TestAuthHandler.SchemeName;
                options.DefaultChallengeScheme = TestAuthHandler.SchemeName;
            })
            .AddScheme<AuthenticationSchemeOptions, TestAuthHandler>(
                TestAuthHandler.SchemeName, _ => { });
        });
    }
}
