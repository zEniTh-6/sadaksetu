UPDATE deadline_events SET pause_cause = 'OFFICER'
WHERE event_type IN ('PAUSED', 'RESUMED');
