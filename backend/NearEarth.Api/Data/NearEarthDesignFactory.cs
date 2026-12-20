using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace NearEarth.Api.Data;

public sealed class NearEarthDesignFactory : IDesignTimeDbContextFactory<NearEarthDbContext>
{
    public NearEarthDbContext CreateDbContext(string[] args) =>
        new(new DbContextOptionsBuilder<NearEarthDbContext>().UseSqlite("Data Source=App_Data/nearearth.db").Options);
}
