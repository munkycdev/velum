using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Velum.Domain.Entities;

namespace Velum.Infrastructure.Persistence.Configurations;

public class ConversationSummaryConfiguration : IEntityTypeConfiguration<ConversationSummary>
{
    public void Configure(EntityTypeBuilder<ConversationSummary> builder)
    {
        builder.HasKey(s => s.SummaryId);

        builder.Property(s => s.Content)
            .IsRequired();

        builder.Property(s => s.Version)
            .IsRequired();

        builder.Property(s => s.ModelIdentifier)
            .IsRequired()
            .HasMaxLength(100);

        builder.Property(s => s.Status)
            .IsRequired()
            .HasConversion<string>()
            .HasMaxLength(20);

        builder.Property(s => s.CreatedAtUtc)
            .IsRequired();

        builder.Property(s => s.InvalidatedAtUtc);

        builder.Property(s => s.InvalidationReason)
            .HasMaxLength(500);
        
        builder.Property(s => s.SummarizationJobId);

        builder.HasOne(s => s.Conversation)
            .WithMany(c => c.Summaries)
            .HasForeignKey(s => s.ConversationId)
            .OnDelete(DeleteBehavior.Cascade);
        
        builder.HasOne(s => s.SummarizationJob)
            .WithMany()
            .HasForeignKey(s => s.SummarizationJobId)
            .OnDelete(DeleteBehavior.SetNull);

        // Index to efficiently find the current summary for a conversation
        builder.HasIndex(s => new { s.ConversationId, s.Status });

        // Index for version ordering within a conversation
        builder.HasIndex(s => new { s.ConversationId, s.Version });

        // Configure the MessageReferences collection
        builder.HasMany(s => s.MessageReferences)
            .WithOne(r => r.Summary)
            .HasForeignKey(r => r.SummaryId)
            .OnDelete(DeleteBehavior.Cascade);

        // EF Core needs to know about the backing field for the collection
        builder.Navigation(s => s.MessageReferences)
            .UsePropertyAccessMode(PropertyAccessMode.Field);
    }
}
