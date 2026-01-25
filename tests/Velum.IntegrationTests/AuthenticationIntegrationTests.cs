using System.Net;
using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using Shouldly;
using Velum.Infrastructure.Persistence;

namespace Velum.IntegrationTests;

public class AuthenticationIntegrationTests : IClassFixture<VelumWebApplicationFactory>
{
    private readonly VelumWebApplicationFactory _factory;
    private readonly HttpClient _client;

    public AuthenticationIntegrationTests(VelumWebApplicationFactory factory)
    {
        _factory = factory;
        _client = _factory.CreateClient();
    }

    [Fact]
    public async Task AuthenticatedRequest_CreatesNewUser_OnFirstLogin()
    {
        // Arrange
        var externalSubject = $"auth0|test-{Guid.NewGuid()}";
        _client.DefaultRequestHeaders.Add("X-Test-Subject", externalSubject);

        // Act
        var response = await _client.GetAsync("/api/users/me");

        // Assert
        if (!response.IsSuccessStatusCode)
        {
            var errorContent = await response.Content.ReadAsStringAsync();
            throw new Exception($"Request failed with status {response.StatusCode}. Content: {errorContent}");
        }
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        
        var result = await response.Content.ReadFromJsonAsync<UserMeResponse>();
        result.ShouldNotBeNull();
        result.UserId.ShouldNotBe(Guid.Empty);

        // Verify user was created in database
        using var scope = _factory.Services.CreateScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<VelumDbContext>();
        
        var user = await dbContext.Users.FindAsync(result.UserId);
        user.ShouldNotBeNull();
        user.ExternalSubject.ShouldBe(externalSubject);
    }

    [Fact]
    public async Task AuthenticatedRequest_ReturnsSameUserId_OnSubsequentLogins()
    {
        // Arrange
        var externalSubject = $"google-oauth2|test-{Guid.NewGuid()}";
        _client.DefaultRequestHeaders.Add("X-Test-Subject", externalSubject);

        // Act - First request
        var response1 = await _client.GetAsync("/api/users/me");
        var result1 = await response1.Content.ReadFromJsonAsync<UserMeResponse>();

        // Act - Second request (simulating subsequent login)
        var response2 = await _client.GetAsync("/api/users/me");
        var result2 = await response2.Content.ReadFromJsonAsync<UserMeResponse>();

        // Assert
        result1.ShouldNotBeNull();
        result2.ShouldNotBeNull();
        result1.UserId.ShouldBe(result2.UserId);

        // Verify only one user exists with this subject
        using var scope = _factory.Services.CreateScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<VelumDbContext>();
        
        var userCount = dbContext.Users.Count(u => u.ExternalSubject == externalSubject);
        userCount.ShouldBe(1);
    }

    [Fact]
    public async Task UnauthenticatedRequest_Returns401()
    {
        // Arrange - No authentication header

        // Act
        var response = await _client.GetAsync("/api/users/me");

        // Assert
        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task DifferentUsers_GetDifferentUserIds()
    {
        // Arrange
        var subject1 = $"auth0|user1-{Guid.NewGuid()}";
        var subject2 = $"auth0|user2-{Guid.NewGuid()}";

        var client1 = _factory.CreateClient();
        client1.DefaultRequestHeaders.Add("X-Test-Subject", subject1);

        var client2 = _factory.CreateClient();
        client2.DefaultRequestHeaders.Add("X-Test-Subject", subject2);

        // Act
        var response1 = await client1.GetAsync("/api/users/me");
        var result1 = await response1.Content.ReadFromJsonAsync<UserMeResponse>();

        var response2 = await client2.GetAsync("/api/users/me");
        var result2 = await response2.Content.ReadFromJsonAsync<UserMeResponse>();

        // Assert
        result1.ShouldNotBeNull();
        result2.ShouldNotBeNull();
        result1.UserId.ShouldNotBe(result2.UserId);
    }

    [Fact]
    public async Task HealthEndpoint_DoesNotRequireAuthentication()
    {
        // Arrange - No authentication header

        // Act
        var response = await _client.GetAsync("/health");

        // Assert
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Fact]
    public async Task HealthApiEndpoint_DoesNotRequireAuthentication()
    {
        // Arrange - No authentication header

        // Act
        var response = await _client.GetAsync("/api/health");

        // Assert
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    private record UserMeResponse(Guid UserId);
}
