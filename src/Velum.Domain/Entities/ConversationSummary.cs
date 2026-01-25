namespace Velum.Domain.Entities;

/// <summary>
/// Represents a derived summary of a conversation.
/// 
/// Summaries are:
/// - Derived from conversation messages (never authoritative over raw data)
/// - Traceable via provenance links to source messages
/// - Versioned and append-only (never deleted, only superseded or invalidated)
/// - Generated asynchronously by background processes
/// 
/// A summary describes what was discussed. It does not interpret, advise, or extrapolate.
/// If insufficient information exists, the summary must say so.
/// </summary>
public class ConversationSummary
{
    private readonly List<SummaryMessageReference> _messageReferences = [];

    public Guid SummaryId { get; set; }
    public Guid ConversationId { get; set; }
    
    /// <summary>
    /// The summary text content. Describes what was discussed, decisions made,
    /// and open questions - without interpretation or speculation.
    /// </summary>
    public required string Content { get; set; }
    
    /// <summary>
    /// Sequential version number within this conversation's summary history.
    /// Starts at 1, increments with each new summary.
    /// </summary>
    public int Version { get; set; }
    
    /// <summary>
    /// Identifier for the model or strategy used to generate this summary.
    /// Supports reproducibility and debugging.
    /// </summary>
    public required string ModelIdentifier { get; set; }
    
    /// <summary>
    /// Current lifecycle status of this summary.
    /// </summary>
    public SummaryStatus Status { get; set; }
    
    /// <summary>
    /// When this summary was created (UTC).
    /// </summary>
    public DateTime CreatedAtUtc { get; set; }
    
    /// <summary>
    /// When this summary was invalidated (UTC). Null if not invalidated.
    /// </summary>
    public DateTime? InvalidatedAtUtc { get; set; }
    
    /// <summary>
    /// Explanation for why this summary was invalidated.
    /// Examples: "Source message modified", "New messages added", "User requested regeneration"
    /// </summary>
    public string? InvalidationReason { get; set; }
    
    /// <summary>
    /// Reference to the job that produced this summary.
    /// Null for summaries created through paths other than the standard job queue.
    /// Provides operational traceability (timing, retries, errors) without duplicating that data here.
    /// </summary>
    public Guid? SummarizationJobId { get; set; }

    // Navigation properties
    public Conversation? Conversation { get; set; }
    public SummarizationJob? SummarizationJob { get; set; }
    
    /// <summary>
    /// Provenance links to the messages this summary was derived from.
    /// Every summary must have at least one message reference.
    /// </summary>
    public IReadOnlyCollection<SummaryMessageReference> MessageReferences => _messageReferences.AsReadOnly();

    /// <summary>
    /// Creates a new summary with the specified provenance.
    /// </summary>
    /// <param name="jobId">Optional reference to the job that produced this summary.</param>
    public static ConversationSummary Create(
        Guid conversationId,
        string content,
        string modelIdentifier,
        int version,
        IEnumerable<Guid> sourceMessageIds,
        Guid? jobId = null)
    {
        var summary = new ConversationSummary
        {
            SummaryId = Guid.NewGuid(),
            ConversationId = conversationId,
            Content = content,
            ModelIdentifier = modelIdentifier,
            Version = version,
            Status = SummaryStatus.Current,
            CreatedAtUtc = DateTime.UtcNow,
            SummarizationJobId = jobId
        };

        var sequenceOrder = 0;
        foreach (var messageId in sourceMessageIds)
        {
            summary._messageReferences.Add(new SummaryMessageReference
            {
                SummaryId = summary.SummaryId,
                MessageId = messageId,
                SequenceOrder = sequenceOrder++
            });
        }

        if (summary._messageReferences.Count == 0)
        {
            throw new InvalidOperationException("A summary must have at least one source message reference.");
        }

        return summary;
    }

    /// <summary>
    /// Marks this summary as superseded by a newer version.
    /// </summary>
    public void MarkSuperseded()
    {
        if (Status != SummaryStatus.Current)
        {
            throw new InvalidOperationException($"Cannot supersede a summary with status {Status}. Only Current summaries can be superseded.");
        }
        
        Status = SummaryStatus.Superseded;
    }

    /// <summary>
    /// Marks this summary as invalidated due to source data changes.
    /// </summary>
    public void Invalidate(string reason)
    {
        if (Status != SummaryStatus.Current)
        {
            throw new InvalidOperationException($"Cannot invalidate a summary with status {Status}. Only Current summaries can be invalidated.");
        }
        
        if (string.IsNullOrWhiteSpace(reason))
        {
            throw new ArgumentException("Invalidation reason is required.", nameof(reason));
        }

        Status = SummaryStatus.Invalidated;
        InvalidatedAtUtc = DateTime.UtcNow;
        InvalidationReason = reason;
    }

    /// <summary>
    /// For EF Core materialization - adds a message reference to the internal collection.
    /// </summary>
    internal void AddMessageReference(SummaryMessageReference reference)
    {
        _messageReferences.Add(reference);
    }
}
