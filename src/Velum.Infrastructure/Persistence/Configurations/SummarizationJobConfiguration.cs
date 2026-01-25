using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Velum.Domain.Entities;

namespace Velum.Infrastructure.Persistence.Configurations;

public class SummarizationJobConfiguration : IEntityTypeConfiguration<SummarizationJob>
{
    public void Configure(EntityTypeBuilder<SummarizationJob> builder)
    {
        builder.HasKey(j => j.JobId);

        builder.Property(j => j.Status)
            .IsRequired()
            .HasConversion<string>()
            .HasMaxLength(20);

        builder.Property(j => j.Reason)
            .IsRequired()
            .HasMaxLength(500);

        builder.Property(j => j.RetryCount)
            .IsRequired();

        builder.Property(j => j.MaxRetries)
            .IsRequired();

        builder.Property(j => j.LastError)
            .HasMaxLength(2000);

        builder.Property(j => j.CreatedAtUtc)
            .IsRequired();

        builder.Property(j => j.UpdatedAtUtc)
            .IsRequired();
        
        builder.Property(j => j.ProcessingDurationMs);

        builder.HasOne(j => j.Conversation)
            .WithMany()
            .HasForeignKey(j => j.ConversationId)
            .OnDelete(DeleteBehavior.Cascade);

        // Index for finding pending jobs to process
        builder.HasIndex(j => new { j.Status, j.CreatedAtUtc });

        // Index for finding existing pending jobs for a conversation (deduplication)
        builder.HasIndex(j => new { j.ConversationId, j.Status });

        // Index for reclaiming stale processing jobs
        builder.HasIndex(j => new { j.Status, j.UpdatedAtUtc });

        // Unique filtered index: only one Pending job per conversation
        // This is the database-level safety net for deduplication
        builder.HasIndex(j => j.ConversationId)
            .HasFilter("[Status] = 'Pending'")
            .IsUnique()
            .HasDatabaseName("IX_SummarizationJobs_ConversationId_UniquePending");
    }
}
