import {installMobile} from './mobile/connection'
import './mobile/connection.css'
import { createRoot } from 'react-dom/client'
import App from './App'

const root = document.getElementById('root')
if (!root) throw new Error('Missing app root')
createRoot(root).render(<App />)

installMobile(root)
