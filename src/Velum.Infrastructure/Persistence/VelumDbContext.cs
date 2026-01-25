using Microsoft.EntityFrameworkCore;
using Velum.Domain.Entities;
using Velum.Infrastructure.Persistence.Configurations;

namespace Velum.Infrastructure.Persistence;

public class VelumDbContext : DbContext
{
    public VelumDbContext(DbContextOptions<VelumDbContext> options) : base(options)
    {
    }

    public DbSet<User> Users => Set<User>();
    public DbSet<Conversation> Conversations => Set<Conversation>();
    public DbSet<Message> Messages => Set<Message>();
    public DbSet<ConversationSummary> ConversationSummaries => Set<ConversationSummary>();
    public DbSet<SummaryMessageReference> SummaryMessageReferences => Set<SummaryMessageReference>();
    public DbSet<SummarizationJob> SummarizationJobs => Set<SummarizationJob>();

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

        // Apply configurations from separate files
        modelBuilder.ApplyConfiguration(new ConversationConfiguration());
        modelBuilder.ApplyConfiguration(new MessageConfiguration());
        modelBuilder.ApplyConfiguration(new ConversationSummaryConfiguration());
        modelBuilder.ApplyConfiguration(new SummaryMessageReferenceConfiguration());
        modelBuilder.ApplyConfiguration(new SummarizationJobConfiguration());
    }
}
