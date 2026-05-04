import React, { useState, useEffect } from 'react';
import JSZip from 'jszip';

interface ExportData {
  elementorJson: any[];
  customCss: string;
  assets: { filename: string; content: string }[];
}

interface ProgressMessage {
  type: 'EXPORT_PROGRESS' | 'EXPORT_COMPLETE';
  progress?: number;
  data?: ExportData;
  message?: string;
}

const App: React.FC = () => {
  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState('');

  useEffect(() => {
    window.onmessage = (event: MessageEvent<ProgressMessage>) => {
      const msg = event.data;
      
      if (msg.type === 'EXPORT_PROGRESS') {
        setProgress(msg.progress || 0);
        setStatus(msg.message || 'Exporting...');
      }
      
      if (msg.type === 'EXPORT_COMPLETE' && msg.data) {
        handleExportComplete(msg.data);
      }
    };
  }, []);

  const handleExportComplete = async (data: ExportData) => {
    setStatus('Creating ZIP file...');
    
    try {
      const zip = new JSZip();
      
      // Add Elementor JSON
      const jsonContent = JSON.stringify(data.elementorJson, null, 2);
      zip.file('elementor-template.json', jsonContent);
      
      // Add custom CSS
      if (data.customCss) {
        zip.file('custom-styles.css', data.customCss);
      }
      
      // Add assets folder with SVGs
      const assetsFolder = zip.folder('assets');
      if (assetsFolder) {
        data.assets.forEach(asset => {
          assetsFolder.file(asset.filename, asset.content);
        });
      }
      
      // Generate and download ZIP
      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `elementor-export-${new Date().toISOString().slice(0, 10)}.zip`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      
      setStatus('Export complete! Download started.');
      setIsExporting(false);
      setProgress(100);
    } catch (error) {
      console.error('Failed to create ZIP:', error);
      setStatus('Error creating ZIP file');
      setIsExporting(false);
    }
  };

  const handleExport = () => {
    setIsExporting(true);
    setProgress(0);
    setStatus('Starting export...');
    parent.postMessage({ pluginMessage: { type: 'EXPORT_TO_ELEMENTOR' } }, '*');
  };

  return (
    <div style={{ padding: '20px', fontFamily: 'system-ui, sans-serif' }}>
      <h2 style={{ margin: '0 0 20px', fontSize: '16px', fontWeight: 600 }}>
        Figma to Elementor
      </h2>
      
      <button
        onClick={handleExport}
        disabled={isExporting}
        style={{
          width: '100%',
          padding: '12px',
          backgroundColor: isExporting ? '#ccc' : '#0d7eea',
          color: 'white',
          border: 'none',
          borderRadius: '6px',
          fontSize: '14px',
          fontWeight: 500,
          cursor: isExporting ? 'not-allowed' : 'pointer',
          transition: 'background-color 0.2s',
        }}
      >
        {isExporting ? 'Exporting...' : 'Export to Elementor'}
      </button>
      
      {isExporting && (
        <div style={{ marginTop: '20px' }}>
          <div style={{ 
            height: '8px', 
            backgroundColor: '#e0e0e0', 
            borderRadius: '4px',
            overflow: 'hidden',
          }}>
            <div style={{
              width: `${progress}%`,
              height: '100%',
              backgroundColor: '#0d7eea',
              transition: 'width 0.3s ease',
            }} />
          </div>
          <p style={{ 
            marginTop: '10px', 
            fontSize: '12px', 
            color: '#666',
            textAlign: 'center',
          }}>
            {status} ({progress}%)
          </p>
        </div>
      )}
      
      {!isExporting && status && (
        <p style={{ 
          marginTop: '15px', 
          fontSize: '12px', 
          color: '#28a745',
          textAlign: 'center',
        }}>
          {status}
        </p>
      )}
      
      <div style={{ 
        marginTop: '25px', 
        padding: '12px', 
        backgroundColor: '#f5f5f5', 
        borderRadius: '6px',
        fontSize: '11px',
        color: '#666',
      }}>
        <strong>What gets exported:</strong>
        <ul style={{ margin: '8px 0 0', paddingLeft: '20px' }}>
          <li>Elementor-compatible JSON</li>
          <li>Custom CSS for complex styles</li>
          <li>SVG assets for vectors</li>
        </ul>
      </div>
    </div>
  );
};

export default App;
