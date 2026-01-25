using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Shouldly;
using System.Net;
using System.Net.Http.Json;
using Velum.Infrastructure.Persistence;

namespace Velum.IntegrationTests;

public class UserResolutionTests : IClassFixture<CustomWebApplicationFactory>
{
    private readonly CustomWebApplicationFactory _factory;

    public UserResolutionTests(CustomWebApplicationFactory factory)
    {
        _factory = factory;
    }

    [Fact]
    public async Task AuthenticatedRequest_CreatesUserRecord_OnFirstRequest()
    {
        // Arrange
        var client = _factory.CreateClient();
        const string testSubject = "auth0|first-user";

        // Act
        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/users/me");
        request.Headers.Add("X-Test-Subject", testSubject);
        var response = await client.SendAsync(request);

        // Assert
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        
        var result = await response.Content.ReadFromJsonAsync<UserMeResponse>();
        result.ShouldNotBeNull();
        result.UserId.ShouldNotBe(Guid.Empty);

        // Verify user was created in database
        using var scope = _factory.Services.CreateScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<VelumDbContext>();
        var user = await dbContext.Users.FirstOrDefaultAsync(u => u.ExternalSubject == testSubject);
        
        user.ShouldNotBeNull();
        user.UserId.ShouldBe(result.UserId);
    }

    [Fact]
    public async Task AuthenticatedRequest_ReusesExistingUser_OnSubsequentRequests()
    {
        // Arrange
        var client = _factory.CreateClient();
        const string testSubject = "auth0|repeat-user";

        // Act - Make first request
        using var request1 = new HttpRequestMessage(HttpMethod.Get, "/api/users/me");
        request1.Headers.Add("X-Test-Subject", testSubject);
        var response1 = await client.SendAsync(request1);
        var result1 = await response1.Content.ReadFromJsonAsync<UserMeResponse>();

        // Act - Make second request with same subject
        using var request2 = new HttpRequestMessage(HttpMethod.Get, "/api/users/me");
        request2.Headers.Add("X-Test-Subject", testSubject);
        var response2 = await client.SendAsync(request2);
        var result2 = await response2.Content.ReadFromJsonAsync<UserMeResponse>();

        // Assert - Same userId returned
        result1.ShouldNotBeNull();
        result2.ShouldNotBeNull();
        result1.UserId.ShouldBe(result2.UserId);

        // Verify only one user exists
        using var scope = _factory.Services.CreateScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<VelumDbContext>();
        var userCount = await dbContext.Users.CountAsync(u => u.ExternalSubject == testSubject);
        
        userCount.ShouldBe(1);
    }

    [Fact]
    public async Task DifferentSubjects_CreateDifferentUsers()
    {
        // Arrange
        var client = _factory.CreateClient();
        const string subject1 = "auth0|user-one";
        const string subject2 = "auth0|user-two";

        // Act
        using var request1 = new HttpRequestMessage(HttpMethod.Get, "/api/users/me");
        request1.Headers.Add("X-Test-Subject", subject1);
        var response1 = await client.SendAsync(request1);
        var result1 = await response1.Content.ReadFromJsonAsync<UserMeResponse>();

        using var request2 = new HttpRequestMessage(HttpMethod.Get, "/api/users/me");
        request2.Headers.Add("X-Test-Subject", subject2);
        var response2 = await client.SendAsync(request2);
        var result2 = await response2.Content.ReadFromJsonAsync<UserMeResponse>();

        // Assert - Different userIds
        result1.ShouldNotBeNull();
        result2.ShouldNotBeNull();
        result1.UserId.ShouldNotBe(result2.UserId);

        // Verify two users exist
        using var scope = _factory.Services.CreateScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<VelumDbContext>();
        var user1 = await dbContext.Users.FirstOrDefaultAsync(u => u.ExternalSubject == subject1);
        var user2 = await dbContext.Users.FirstOrDefaultAsync(u => u.ExternalSubject == subject2);
        
        user1.ShouldNotBeNull();
        user2.ShouldNotBeNull();
        user1.UserId.ShouldNotBe(user2.UserId);
    }

    private record UserMeResponse(Guid UserId);
}
