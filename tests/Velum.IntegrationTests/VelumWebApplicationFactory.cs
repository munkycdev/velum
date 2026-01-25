using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Velum.Infrastructure.Persistence;
using Velum.IntegrationTests.Helpers;

namespace Velum.IntegrationTests;

/// <summary>
/// Custom WebApplicationFactory for integration testing with in-memory database
/// and mock authentication.
/// </summary>
public class VelumWebApplicationFactory : WebApplicationFactory<Program>
{
    private readonly string _databaseName = $"TestDatabase_{Guid.NewGuid()}";

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        
        builder.ConfigureTestServices(services =>
        {
            // Remove SQL Server DbContext and its dependencies
            var descriptor = services.SingleOrDefault(d => d.ServiceType == typeof(DbContextOptions<VelumDbContext>));
            if (descriptor != null)
            {
                services.Remove(descriptor);
            }
            
            // Also remove the DbContext itself so it can be re-registered
            var dbContextDescriptor = services.SingleOrDefault(d => d.ServiceType == typeof(VelumDbContext));
            if (dbContextDescriptor != null)
            {
                services.Remove(dbContextDescriptor);
            }

            // Add in-memory database with consistent name for this factory instance
            services.AddDbContext<VelumDbContext>(options =>
            {
                options.UseInMemoryDatabase(_databaseName);
            });

            // Remove existing authentication services
            services.RemoveAll(typeof(Microsoft.AspNetCore.Authentication.IAuthenticationService));
            
            // Replace authentication with test authentication
            // Clear all existing authentication schemes first
            var authenticationSchemes = services.Where(s => 
                s.ServiceType == typeof(Microsoft.AspNetCore.Authentication.IAuthenticationSchemeProvider)).ToList();
            foreach (var scheme in authenticationSchemes)
            {
                services.Remove(scheme);
            }

            services.AddAuthentication(options =>
            {
                options.DefaultScheme = TestAuthHandler.SchemeName;
                options.DefaultAuthenticateScheme = TestAuthHandler.SchemeName;
                options.DefaultChallengeScheme = TestAuthHandler.SchemeName;
            })
            .AddScheme<AuthenticationSchemeOptions, TestAuthHandler>(TestAuthHandler.SchemeName, _ => { });
        });
    }
}
