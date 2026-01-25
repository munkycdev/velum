namespace Velum.Domain.Entities;

/// <summary>
/// Represents a provenance link between a summary and a source message.
/// This junction table tracks exactly which messages were used to generate each summary,
/// enabling traceability back to source material.
/// 
/// Provenance is mandatory - no summary may exist without at least one message reference.
/// </summary>
public class SummaryMessageReference
{
    public Guid SummaryId { get; set; }
    public Guid MessageId { get; set; }
    
    /// <summary>
    /// The order in which this message was included in the summarization request.
    /// Preserves the sequence for reproducibility.
    /// </summary>
    public int SequenceOrder { get; set; }

    // Navigation properties
    public ConversationSummary? Summary { get; set; }
    public Message? Message { get; set; }
}
