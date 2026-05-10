# GTM Toolkit

GTM Toolkit is a web application designed to enhance Google Tag Manager (GTM) management through relationship tracking, version history analysis, and container visualisation.

## Overview

The GTM Toolkit bridges the gap between the standard GTM interface and advanced container auditing needs. It currently supports:

- **Trace Relationships**: Instantly see which Tags use which Variables, which Triggers fire which Tags, and where specific Variables are referenced—including nested variable dependencies.
- **Audit Version History**: Track the lifecycle of every component (Tags, Triggers, Variables) across the entire history of the container, identifying exactly when items were created, modified, or deleted.
- **Analyze Container Health**: Gain insights into container bloat, utilisation stats, and component growth over time with interactive visualisations.
- **Differential Sync**: Fetch container data from the GTM API, skipping versions that have already been processed and stored locally.
- **Secure and Private**: Built with Flask and IndexedDB, the toolkit keeps container data stored securely in the browser's local storage while leveraging Google OAuth for secure API access.

## Planning Notes

    Relationships
    - For all Tags, Variables, Triggers (X used by Y, Y uses X)

    Timeline
    - Full history of Tags, Variables, Triggers

    Version Fetcher
    - Requires manually copying version table but not problematic

    Container Visualisations
    - # of Tags/Variables/Triggers over time
    - # of Deletions/Additions/Modifications
    
    Container Comparisons
    - Compare different containers from one another
    - Utilisation Stats, Last published date, etc across all containers

    -----------------------------

    Uses Google OAuth
    - Service account credentials (password in Secret Manager? Read-only access)

    Data stored in Firestore/BigQuery
    - BigQuery might be better for relationships but Firestore quicker access

    Cloud Run Service
    - Should support concurrent users accessing/updating tool
    
    Google-like UI
    - Mimic UI of Google Tag Manager / Looker Studio



## TODO

 - Move Logout & Wipe Data Buttons to Settings modal. Keep this button fixed to top right
 - Move account id and GTM ID underneath GTM Container Name
 - For long tables ensure scroll is in table only and fix header.
 - Ensure table width does not exceed page width.
 - Show container list for adding in a better format.
 - Have copy to clipboard button before link to GTM version page.
 - Button to switch X axis to either version number or publish date in Stats graph
 - Add graph to show when modifications/deletions/additions took place on Stats page
 - Make "Open in GTM" button open to default workspace for the container.
 - Show tooltip on graph while hovering over data points.


### Bigger Features

 - Move Database into GCP for collaborative use (perhaps retain local use functionality)
 - Clicking on component in row or id listed in column opens the component modal to right (like in GTM UI)
 - This component modal will allow to view full history of component, clicking each different version and observing the JSON change for the element.
 - Table usability features like sorting, filtering, searching.
 - Show tooltip of component if ID hovered over in component table.