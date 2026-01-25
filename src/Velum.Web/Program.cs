using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authentication.OpenIdConnect;
using Microsoft.OpenApi.Models;
using Velum.Application;
using Velum.Infrastructure;
using Velum.Web.Components;
using Velum.Web.Middleware;

var builder = WebApplication.CreateBuilder(args);

// Add services to the container.
var isTesting = builder.Environment.EnvironmentName == "Testing";

builder.Services.AddApplication();
builder.Services.AddInfrastructure(
    builder.Configuration, 
    skipDbContext: isTesting,
    skipBackgroundJobs: isTesting);

// Configure Authentication - skip OpenIdConnect in test environment
if (!isTesting)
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

// Add controllers with OpenAPI support
builder.Services.AddControllers();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(options =>
{
    options.SwaggerDoc("v1", new OpenApiInfo
    {
        Title = "Velum API",
        Version = "v1",
        Description = "Professional memory and sense-making system API. Conversations are the primary unit of thinking."
    });
    
    // Include XML comments for better documentation
    var xmlFilename = $"{System.Reflection.Assembly.GetExecutingAssembly().GetName().Name}.xml";
    var xmlPath = Path.Combine(AppContext.BaseDirectory, xmlFilename);
    if (File.Exists(xmlPath))
    {
        options.IncludeXmlComments(xmlPath);
    }
});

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

// Enable Swagger in development
if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI(options =>
    {
        options.SwaggerEndpoint("/swagger/v1/swagger.json", "Velum API v1");
        options.RoutePrefix = "swagger";
    });
}

app.UseStatusCodePagesWithReExecute("/not-found", createScopeForStatusCodePages: true);
app.UseHttpsRedirection();

app.UseAuthentication();
app.UseAuthorization();

// User resolution middleware - must run after authentication
app.UseUserResolution();

app.UseAntiforgery();

// Map controllers
app.MapControllers();

// Legacy minimal API endpoints - keeping /health at root for backwards compatibility
app.MapGet("/health", () => Results.Ok(new { status = "healthy" }))
    .AllowAnonymous();

app.MapStaticAssets();
app.MapRazorComponents<App>()
    .AddInteractiveServerRenderMode();

app.Run();

// Make Program class accessible for testing
public partial class Program { }
