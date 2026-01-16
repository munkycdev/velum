namespace Velum.Web.Middleware;

public static class MiddlewareExtensions
{
    public static IApplicationBuilder UseUserResolution(this IApplicationBuilder app)
    {
        return app.UseMiddleware<UserResolutionMiddleware>();
    }
}
