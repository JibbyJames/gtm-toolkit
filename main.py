import os
import io
import json
import pandas as pd
from flask import Flask, render_template, request, redirect, session, url_for, jsonify
from google_auth_oauthlib.flow import Flow
from google.oauth2.credentials import Credentials
from googleapiclient.discovery import build

app = Flask(__name__)
# Secret key needed for Flask session management
app.secret_key = os.environ.get("FLASK_SECRET_KEY", "super_secret_development_key")

# Must match the credentials you create in GCP
CLIENT_SECRETS_FILE = "gtm-toolkit-oauth.json"
SCOPES = ['https://www.googleapis.com/auth/tagmanager.readonly']

# Ensure HTTPs in Cloud Run
os.environ['OAUTHLIB_INSECURE_TRANSPORT'] = '1' if os.environ.get('PORT') else '0'

# --- ROUTES ---

@app.route('/')
def index():
    logged_in = 'credentials' in session
    return render_template('index.html', logged_in=logged_in)

@app.route('/login')
def login():
    # Setup OAuth flow
    flow = Flow.from_client_secrets_file(
        CLIENT_SECRETS_FILE, scopes=SCOPES)
    
    flow.redirect_uri = url_for('oauth2callback', _external=True)
    
    authorization_url, state = flow.authorization_url(
        access_type='offline',
        include_granted_scopes='true',
        prompt='consent')
    
    session['state'] = state
    
    # NEW: Save the PKCE code verifier to the user's session
    session['code_verifier'] = flow.code_verifier 
    
    return redirect(authorization_url)

@app.route('/oauth2callback')
def oauth2callback():
    state = session['state']
    flow = Flow.from_client_secrets_file(
        CLIENT_SECRETS_FILE, scopes=SCOPES, state=state)
    flow.redirect_uri = url_for('oauth2callback', _external=True)
    
    # NEW: Restore the PKCE code verifier from the session
    flow.code_verifier = session.get('code_verifier') 
    
    authorization_response = request.url
    flow.fetch_token(authorization_response=authorization_response)
    
    # Store credentials in the session
    credentials = flow.credentials
    session['credentials'] = {
        'token': credentials.token,
        'refresh_token': credentials.refresh_token,
        'token_uri': credentials.token_uri,
        'client_id': credentials.client_id,
        'client_secret': credentials.client_secret,
        'scopes': credentials.scopes
    }
    return redirect(url_for('index'))

@app.route('/logout')
def logout():
    session.pop('credentials', None)
    return redirect(url_for('index'))

@app.route('/api/containers')
def get_containers():
    if 'credentials' not in session:
        return jsonify({'error': 'Not authenticated'}), 401
    
    try:
        creds_data = session['credentials']
        creds = Credentials(
            token=creds_data['token'],
            refresh_token=creds_data['refresh_token'],
            token_uri=creds_data['token_uri'],
            client_id=creds_data['client_id'],
            client_secret=creds_data['client_secret'],
            scopes=creds_data['scopes']
        )
        service = build('tagmanager', 'v2', credentials=creds)
        
        accounts_response = service.accounts().list().execute()
        accounts = accounts_response.get('account', [])
        
        all_containers = []
        for account in accounts:
            containers_response = service.accounts().containers().list(parent=account['path']).execute()
            containers = containers_response.get('container', [])
            for c in containers:
                all_containers.append({
                    'accountId': account['accountId'],
                    'containerId': c['containerId'],
                    'name': c['name'],
                    'publicId': c.get('publicId', '')
                })
                
        return jsonify({'containers': all_containers})
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/parse', methods=['POST'])
def parse_data():
    raw_data = request.json.get('clipboard_data') if request.is_json else request.form.get('clipboard_data')
    
    if not raw_data:
        return jsonify({'error': 'No data provided'}), 400

    try:
        data_io = io.StringIO(raw_data)
        df = pd.read_csv(data_io, sep='\t', header=None)
        
        # Ensure we don't fail if there are fewer columns than expected
        expected_cols = ['Version', 'Status', 'Name', 'Created_Date', 'Published_Date', 'Author']
        if len(df.columns) > len(expected_cols):
            df = df.iloc[:, :len(expected_cols)]
        df.columns = expected_cols[:len(df.columns)]
        
        # Fill NaN with empty string to avoid JSON serialization issues
        df = df.fillna('')
        
        # Return as JSON array of dicts
        return jsonify({'versions': df.to_dict(orient='records')})
        
    except Exception as e:
        return jsonify({'error': str(e)}), 400

@app.route('/api/containers/<account_id>/<container_id>/version_headers')
def get_version_headers(account_id, container_id):
    if 'credentials' not in session:
        return jsonify({'error': 'Not authenticated'}), 401
    
    try:
        creds_data = session['credentials']
        creds = Credentials(
            token=creds_data['token'],
            refresh_token=creds_data['refresh_token'],
            token_uri=creds_data['token_uri'],
            client_id=creds_data['client_id'],
            client_secret=creds_data['client_secret'],
            scopes=creds_data['scopes']
        )
        service = build('tagmanager', 'v2', credentials=creds)
        
        path = f"accounts/{account_id}/containers/{container_id}"
        response = service.accounts().containers().version_headers().list(parent=path).execute()
        headers = response.get('containerVersionHeader', [])
        return jsonify({'version_headers': headers})
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/containers/<account_id>/<container_id>/versions/<version_id>')
def get_container_version(account_id, container_id, version_id):
    if 'credentials' not in session:
        return jsonify({'error': 'Not authenticated'}), 401
    
    try:
        creds_data = session['credentials']
        creds = Credentials(
            token=creds_data['token'],
            refresh_token=creds_data['refresh_token'],
            token_uri=creds_data['token_uri'],
            client_id=creds_data['client_id'],
            client_secret=creds_data['client_secret'],
            scopes=creds_data['scopes']
        )
        service = build('tagmanager', 'v2', credentials=creds)
        
        path = f"accounts/{account_id}/containers/{container_id}/versions/{version_id}"
        response = service.accounts().containers().versions().get(path=path).execute()
        return jsonify({'version': response})
    except Exception as e:
        return jsonify({'error': str(e)}), 500

if __name__ == '__main__':
    port = int(os.environ.get('PORT', 8080))
    app.run(host='0.0.0.0', port=port, debug=True)