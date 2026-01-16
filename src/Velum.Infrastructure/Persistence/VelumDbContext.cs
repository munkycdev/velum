using Microsoft.EntityFrameworkCore;
using Velum.Domain.Entities;

namespace Velum.Infrastructure.Persistence;

public class VelumDbContext : DbContext
{
    public VelumDbContext(DbContextOptions<VelumDbContext> options) : base(options)
    {
    }

    public DbSet<User> Users => Set<User>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        modelBuilder.Entity<User>(entity =>
        {
            entity.HasKey(e => e.UserId);
            entity.Property(e => e.ExternalSubject)
                .IsRequired()
                .HasMaxLength(256);
            entity.HasIndex(e => e.ExternalSubject)
                .IsUnique();
            entity.Property(e => e.CreatedAt)
                .IsRequired();
        });
    }
}
