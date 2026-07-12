namespace Opsis.Backend.TransportServices;

public static class DbEndpoint
{
    const _logger = ILogger<DbEndpoint>;
    
    public static void DeleteDb(this WebApplication app)
    {
        app.MapDelete("/api/database", async () =>
        {
            try
            {

            }
            catch (Exception e)
            {
                Console.WriteLine(e);
                throw;
            }
        });
    }
}
