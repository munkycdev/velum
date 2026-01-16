using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authentication.OpenIdConnect;
using Velum.Application;
using Velum.Infrastructure;
using Velum.Web.Components;
using Velum.Web.Middleware;

var builder = WebApplication.CreateBuilder(args);

// Add services to the container.
builder.Services.AddApplication();
builder.Services.AddInfrastructure(builder.Configuration, skipDbContext: builder.Environment.EnvironmentName == "Testing");

// Configure Authentication - skip OpenIdConnect in test environment
if (builder.Environment.EnvironmentName != "Testing")
{
    builder.Services.AddAuthentication(options =>
    {
        options.DefaultScheme = CookieAuthenticationDefaults.AuthenticationScheme;
        options.DefaultChallengeScheme = OpenIdConnectDefaults.AuthenticationScheme;
    })
    .AddCookie()
    .AddOpenIdConnect(options =>
    {
        var auth0Config = builder.Configuration.GetSection("Auth0");
        
        options.Authority = $"https://{auth0Config["Domain"]}";
        options.ClientId = auth0Config["ClientId"]!;
        options.ClientSecret = auth0Config["ClientSecret"]!;
        
        options.ResponseType = "code";
        options.Scope.Clear();
        options.Scope.Add("openid");
        options.Scope.Add("profile");
        options.Scope.Add("email");
        
        options.CallbackPath = "/signin-oidc";
        options.SignedOutCallbackPath = "/signout-callback-oidc";
        
        options.SaveTokens = true;
        options.GetClaimsFromUserInfoEndpoint = true;
        
        // Map the 'sub' claim to NameIdentifier for easier access
        options.TokenValidationParameters.NameClaimType = "name";
        options.TokenValidationParameters.RoleClaimType = "role";
    });
}

builder.Services.AddAuthorization();

builder.Services.AddRazorComponents()
    .AddInteractiveServerComponents();

var app = builder.Build();

// Configure the HTTP request pipeline.
if (!app.Environment.IsDevelopment())
{
    app.UseExceptionHandler("/Error", createScopeForErrors: true);
    // The default HSTS value is 30 days. You may want to change this for production scenarios, see https://aka.ms/aspnetcore-hsts.
    app.UseHsts();
}
app.UseStatusCodePagesWithReExecute("/not-found", createScopeForStatusCodePages: true);
app.UseHttpsRedirection();

app.UseAuthentication();
app.UseAuthorization();

// User resolution middleware - must run after authentication
app.UseUserResolution();

app.UseAntiforgery();

// Minimal health endpoint for testing
app.MapGet("/health", () => Results.Ok(new { status = "healthy" }));

// Test endpoint to verify authentication and user resolution
app.MapGet("/api/user/me", (Velum.Application.Services.UserContext userContext) =>
{
    return Results.Ok(new { userId = userContext.UserId });
})
.RequireAuthorization();

app.MapStaticAssets();
app.MapRazorComponents<App>()
    .AddInteractiveServerRenderMode();

app.Run();

// Make Program class accessible for testing
public partial class Program { }
