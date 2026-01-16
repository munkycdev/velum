using Microsoft.AspNetCore.Mvc.Testing;
using Shouldly;
using System.Net;

namespace Velum.IntegrationTests;

public class WebApplicationTests : IClassFixture<VelumWebApplicationFactory>
{
    private readonly VelumWebApplicationFactory _factory;
    private readonly HttpClient _client;

    public WebApplicationTests(VelumWebApplicationFactory factory)
    {
        _factory = factory;
        _client = factory.CreateClient();
    }

    [Fact]
    public async Task HealthEndpoint_ShouldReturnOk()
    {
        // Act
        var response = await _client.GetAsync("/health");

        // Assert
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        
        var content = await response.Content.ReadAsStringAsync();
        content.ShouldContain("healthy");
    }

    [Fact]
    public async Task Application_ShouldBootSuccessfully()
    {
        // This test verifies the application can start without errors
        // The fact that the test fixture is created successfully means the app boots
        
        // Arrange & Act
        var client = _factory.CreateClient();

        // Assert
        client.ShouldNotBeNull();
    }
}
